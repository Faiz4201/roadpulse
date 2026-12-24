"""RoadPulse FastAPI Backend — AI Road Hazard Detection & Municipal Reporting API."""

from __future__ import annotations

import base64
import logging
from collections import Counter
from typing import Any, Dict, List, Optional

from fastapi import Request, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from accounts import router, session, table, limit, digest, APIError
from worker import router as worker_router, WORKER_PATHS
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from config import BASE_DIR, settings
from db import repository
from detector import detector
from report_generator import generate_csv, generate_pdf
from scoring import VALID_HAZARD_TYPES, calculate_severity

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("roadpulse.api")

app = FastAPI(
    title="RoadPulse API",
    description="Crowdsourced Ground-Level Road Hazard Map & Municipal Reporting System",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins if settings.cors_origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(worker_router)


@app.middleware("http")
async def guard(request: Request, call_next):
    path = request.url.path.rstrip("/")
    if path.startswith("/api/") and request.method != "OPTIONS":
        if request.method != "GET" and request.headers.get("sec-fetch-site") == "cross-site":
            return JSONResponse({"detail": "Cross-site request blocked"}, 403)
        if path not in WORKER_PATHS and path not in ("/api/health", "/api/auth/login", "/api/auth/register", "/api/logout"):
            try:
                user = await run_in_threadpool(session, request)
            except HTTPException as error:
                return JSONResponse({"detail": error.detail}, error.status_code)
            request.state.user = user
            if user["must_change"] and path not in ("/api/me", "/api/auth/change"):
                return JSONResponse({"detail": "Set your password first."}, 403)
            if (path.startswith(("/api/admin/", "/api/reports/")) or path == "/api/stats"
                    or path.endswith("/resolve")) and not user["is_admin"]:
                return JSONResponse({"detail": "Admin access required."}, 403)
    response = await call_next(request)
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    return response


# Serve local raw/annotated images when running in DEMO_MODE
settings.ensure_local_dirs()
if settings.demo_mode:
    for bucket in (settings.raw_bucket, settings.annotated_bucket):
        app.mount(f"/media/{bucket}", StaticFiles(directory=settings.local_storage_dir / bucket), name=bucket)


def _validate_hazard_type(hazard_type: str) -> str:
    cleaned = hazard_type.strip().lower()
    if cleaned not in VALID_HAZARD_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid hazard_type '{hazard_type}'. Must be one of: {', '.join(VALID_HAZARD_TYPES)}.",
        )
    return cleaned


def _to_geojson(hazards: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": h["id"],
                "geometry": {
                    "type": "Point",
                    "coordinates": [h["longitude"], h["latitude"]],
                },
                "properties": h,
            }
            for h in hazards
        ],
    }


@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "RoadPulse API",
        "demo_mode": settings.demo_mode,
        "gemini_enabled": bool(settings.gemini_api_key),
        "dedup_radius_meters": settings.dedup_radius_meters,
    }


@app.get("/api/stats")
def get_stats(city: Optional[str] = Query(default=None)) -> Dict[str, Any]:
    all_hazards = repository.list_hazards(city=city)
    open_hazards = [h for h in all_hazards if h["status"] != "resolved"]
    high_priority = [h for h in open_hazards if h["priority"] == "HIGH"]
    total_confirmations = sum(int(h.get("confirmations_count", 1)) for h in all_hazards)

    type_counts = Counter(h["hazard_type"] for h in open_hazards)
    priority_counts = Counter(h["priority"] for h in open_hazards)
    most_affected = type_counts.most_common(1)[0][0] if type_counts else "none"
    avg_severity = (
        round(sum(h["severity_score"] for h in open_hazards) / len(open_hazards), 1)
        if open_hazards
        else 0.0
    )

    return {
        "total_hazards": len(all_hazards),
        "total_open": len(open_hazards),
        "resolved_count": len(all_hazards) - len(open_hazards),
        "high_priority_count": len(high_priority),
        "total_confirmations": total_confirmations,
        "most_affected_type": most_affected,
        "avg_severity": avg_severity,
        "by_type": [
            {"type": t, "count": type_counts.get(t, 0)} for t in VALID_HAZARD_TYPES
        ],
        "by_priority": [
            {"priority": p, "count": priority_counts.get(p, 0)}
            for p in ("HIGH", "MEDIUM", "LOW")
        ],
    }


@app.post("/api/hazards/analyze")
async def analyze_preview(
    request: Request,
    image: UploadFile = File(...),
    hazard_type: str = Form(...),
    city: str = Form(""),
    ward_or_area: str = Form(""),
) -> Dict[str, Any]:
    """Preview AI detection, annotated image, and severity breakdown without saving."""
    h_type = _validate_hazard_type(hazard_type)
    limit("photo:" + request.state.user["id"], 30)
    raw_bytes = await image.read(4194305)
    if len(raw_bytes) > 4194304:
        raise HTTPException(413, "Use a photo under 4 MB.")
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")

    try:
        analysis = detector.analyze(
            image_bytes=raw_bytes,
            hazard_type=h_type,
            city=city,
            ward_or_area=ward_or_area,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "hazard_type": h_type,
        "annotated_image_base64": "data:image/jpeg;base64,"
        + base64.b64encode(analysis.annotated_bytes).decode("ascii"),

        "analysis": analysis.to_dict(),
        "review_required": True,
    }


@app.post("/api/hazards/analyze-and-submit")
async def analyze_and_submit(
    request: Request,
    image: UploadFile = File(...),
    hazard_type: str = Form(...),
    latitude: float = Form(...),
    longitude: float = Form(...),
    note: str = Form(""),
    city: str = Form(""),
    ward_or_area: str = Form(""),
) -> Dict[str, Any]:
    """Analyze road photo with AI, deduplicate within 20m, and persist hazard."""
    h_type = _validate_hazard_type(hazard_type)
    if not (-90.0 <= latitude <= 90.0 and -180.0 <= longitude <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid GPS latitude/longitude coordinates.")

    limit("photo:" + request.state.user["id"], 30)
    raw_bytes = await image.read(4194305)
    if len(raw_bytes) > 4194304:
        raise HTTPException(413, "Use a photo under 4 MB.")
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")

    try:
        analysis = detector.analyze(
            image_bytes=raw_bytes,
            hazard_type=h_type,
            city=city,
            ward_or_area=ward_or_area,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    import hashlib
    photo_hash = hashlib.sha256(analysis.raw_bytes).hexdigest()
    if table("queue").select("id").eq("photo_hash", photo_hash).limit(1).execute().data:
        raise HTTPException(409, "That photo was already submitted. Use a fresh photo.")
    if any(len(x)>100 or x.strip().startswith(("=", "+", "-", "@")) or "<" in x or ">" in x
           for x in (city, ward_or_area)) or len(note)>1000:
        raise HTTPException(400, "Check your location and note.")
    raw_url, annotated_url = repository.upload_images(analysis.raw_bytes, analysis.annotated_bytes)
    details = dict(hazard_type=h_type, latitude=latitude, longitude=longitude,
                   city=city.strip() or settings.default_city, ward_or_area=ward_or_area.strip(),
                   note=note.strip(), raw_image_url=raw_url, annotated_image_url=annotated_url)
    table("queue").insert({"user_id":request.state.user["id"], "photo_hash":photo_hash,
                           "details":details}).execute()
    return {"pending":True, "message":"Queued for automatic Gemma photo screening. If the worker is offline, your report will wait safely. Track it in My reports."}


@app.get("/api/hazards")
def list_hazards(
    hazard_type: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    hazards = repository.list_hazards(
        hazard_type=hazard_type,
        priority=priority,
        status=status,
        city=city,
    )
    geojson = _to_geojson(hazards)
    return {
        "count": len(hazards),
        "hazards": hazards,
        "type": geojson["type"],
        "features": geojson["features"],
    }


@app.get("/api/hazards/{hazard_id}")
def get_hazard(hazard_id: str) -> Dict[str, Any]:
    hazard = repository.get_hazard(hazard_id)
    if not hazard:
        raise HTTPException(status_code=404, detail="Hazard not found.")
    hazard.pop("reports", None)
    return hazard


@app.post("/api/hazards/{hazard_id}/confirm")
def confirm_hazard(hazard_id: str, request: Request):
    try:
        repository.client.rpc("rp_vote", {"uid":request.state.user["id"], "hid":hazard_id}).execute()
    except APIError as exc:
        raise HTTPException(409, "Already confirmed or closed.") from exc
    updated = repository.get_hazard(hazard_id)
    updated.pop("reports",None)
    return {"hazard": updated}


@app.patch("/api/hazards/{hazard_id}/resolve")
def resolve_hazard(hazard_id: str) -> Dict[str, Any]:
    updated = repository.resolve_hazard(hazard_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Hazard not found.")
    return {
        "message": "Hazard marked as resolved.",
        "hazard": updated,
    }


@app.get("/api/reports/export/csv")
def export_csv(
    hazard_type: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
) -> Response:
    hazards = repository.list_hazards(
        hazard_type=hazard_type,
        priority=priority,
        status=status,
        city=city,
    )
    csv_bytes = generate_csv([h for h in hazards if not h.get("ai_summary", "").startswith("Gemma")])
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="roadpulse_hazards_report.csv"'
        },
    )


@app.get("/api/reports/export/pdf")
def export_pdf(
    hazard_type: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
) -> Response:
    hazards = repository.list_hazards(
        hazard_type=hazard_type,
        priority=priority,
        status=status,
        city=city,
    )
    pdf_bytes = generate_pdf(
        hazards=[h for h in hazards if not h.get("ai_summary", "").startswith("Gemma")],
        city_filter=city,
        type_filter=hazard_type,
        priority_filter=priority,
        status_filter=status,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="roadpulse_municipal_dossier.pdf"'
        },
    )


if settings.serve_frontend:
    dist = BASE_DIR.parent / "frontend" / "dist"
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/", include_in_schema=False)
    @app.get("/report", include_in_schema=False)
    @app.get("/mine", include_in_schema=False)
    @app.get("/admin", include_in_schema=False)
    @app.get("/municipal", include_in_schema=False)
    def frontend():
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
