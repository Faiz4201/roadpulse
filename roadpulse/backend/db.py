"""Database & Storage repository layer for RoadPulse.

Supports:
- `SupabaseRepository`: PostgreSQL + PostGIS RPC `find_nearby_hazard` + Storage buckets.
- `DemoRepository`: Local JSON-persisted store + disk image storage with exact
  20m Haversine deduplication and pre-seeded demo hazards so the full app runs
  immediately without cloud credentials.
"""

from __future__ import annotations

import json
import logging
import math
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from config import settings
from detector import generate_demo_hazard_images
from scoring import calculate_severity, build_fallback_summary

logger = logging.getLogger("roadpulse.db")


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in meters between two WGS84 coordinates."""
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _enrich_hazard(record: Dict[str, Any]) -> Dict[str, Any]:
    """Attach live score breakdown & Google Maps link to a hazard dict."""
    enriched = dict(record)
    breakdown = calculate_severity(
        bbox_area_ratio=float(enriched.get("bbox_area_ratio", 0.0)),
        ai_confidence=float(enriched.get("ai_confidence", 0.0)),
        confirmations_count=int(enriched.get("confirmations_count", 1)),
    )
    enriched["score_breakdown"] = breakdown
    lat = enriched.get("latitude", 0.0)
    lon = enriched.get("longitude", 0.0)
    enriched["google_maps_url"] = f"https://www.google.com/maps?q={lat},{lon}"
    return enriched


class DemoRepository:
    """Local JSON + filesystem repository mirroring PostGIS behavior."""

    def __init__(self) -> None:
        settings.ensure_local_dirs()
        self.db_path: Path = settings.local_storage_dir / "demo_db.json"
        self.data: Dict[str, Any] = {"hazards": [], "reports": []}
        self._load_or_seed()

    def _save(self) -> None:
        self.db_path.write_text(json.dumps(self.data, indent=2), encoding="utf-8")

    def _write_media(self, bucket: str, filename: str, content: bytes) -> str:
        target_dir = settings.local_storage_dir / bucket
        target_dir.mkdir(parents=True, exist_ok=True)
        path = target_dir / filename
        path.write_bytes(content)
        return f"{settings.public_base_url}/media/{bucket}/{filename}"

    def _load_or_seed(self) -> None:
        if self.db_path.exists():
            try:
                loaded = json.loads(self.db_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict) and loaded.get("hazards"):
                    self.data = loaded
                    logger.info("Loaded %d demo hazards from %s", len(self.data["hazards"]), self.db_path)
                    return
            except Exception as exc:
                logger.warning("Failed reading demo DB (%s); re-seeding.", exc)

        self._seed_demo_data()

    def _seed_demo_data(self) -> None:
        """Seed 8 realistic Lucknow road hazards across all types & severities."""
        now = datetime.now(timezone.utc)
        seeds = [
            {
                "hazard_type": "pothole",
                "status": "open",
                "latitude": 26.8489,
                "longitude": 80.9468,
                "city": "Lucknow",
                "ward_or_area": "Hazratganj Crossing",
                "confirmations_count": 5,
                "ratio_override": 0.21,
                "conf_override": 0.91,
                "note": "Deep crater on left lane right after the traffic signal; two-wheelers swerving abruptly.",
                "hours_ago": 3,
            },
            {
                "hazard_type": "waterlogging",
                "status": "verified",
                "latitude": 26.8542,
                "longitude": 80.9585,
                "city": "Lucknow",
                "ward_or_area": "Gokhale Marg Underpass",
                "confirmations_count": 4,
                "ratio_override": 0.26,
                "conf_override": 0.86,
                "note": "Drainage choked after morning shower; knee-deep standing water slowing buses.",
                "hours_ago": 7,
            },
            {
                "hazard_type": "blockage",
                "status": "open",
                "latitude": 26.8421,
                "longitude": 80.9412,
                "city": "Lucknow",
                "ward_or_area": "Vidhan Sabha Marg",
                "confirmations_count": 3,
                "ratio_override": 0.19,
                "conf_override": 0.87,
                "note": "Unbarricaded excavation rubble and fallen branch occupying the curb lane.",
                "hours_ago": 11,
            },
            {
                "hazard_type": "speedbreaker",
                "status": "open",
                "latitude": 26.8608,
                "longitude": 80.9524,
                "city": "Lucknow",
                "ward_or_area": "Sikandarbagh Chauraha",
                "confirmations_count": 2,
                "ratio_override": 0.13,
                "conf_override": 0.74,
                "note": "Steep unmarked asphalt hump with zero reflective paint or warning board.",
                "hours_ago": 22,
            },
            {
                "hazard_type": "pothole",
                "status": "open",
                "latitude": 26.8355,
                "longitude": 80.9228,
                "city": "Lucknow",
                "ward_or_area": "Charbagh Station Road",
                "confirmations_count": 3,
                "ratio_override": 0.14,
                "conf_override": 0.84,
                "note": "Cluster of sharp-edged potholes outside the auto stand exit.",
                "hours_ago": 30,
            },
            {
                "hazard_type": "waterlogging",
                "status": "open",
                "latitude": 26.8515,
                "longitude": 80.9912,
                "city": "Lucknow",
                "ward_or_area": "Gomti Nagar Patrakarpuram",
                "confirmations_count": 1,
                "ratio_override": 0.11,
                "conf_override": 0.72,
                "note": "Persistent sewage overflow pooling along the market service lane.",
                "hours_ago": 38,
            },
            {
                "hazard_type": "speedbreaker",
                "status": "open",
                "latitude": 26.8392,
                "longitude": 80.9618,
                "city": "Lucknow",
                "ward_or_area": "Cantt Road Near School Gate",
                "confirmations_count": 1,
                "ratio_override": 0.08,
                "conf_override": 0.64,
                "note": "Newly laid hump without zebra striping or night reflectors.",
                "hours_ago": 49,
            },
            {
                "hazard_type": "pothole",
                "status": "resolved",
                "latitude": 26.8634,
                "longitude": 80.9410,
                "city": "Lucknow",
                "ward_or_area": "Nishatganj Bridge Approach",
                "confirmations_count": 2,
                "ratio_override": 0.10,
                "conf_override": 0.82,
                "note": "Patched by PWD night crew following civic dossier submission.",
                "hours_ago": 74,
            },
        ]

        hazards = []
        reports = []
        for idx, item in enumerate(seeds):
            # Seed images must have the same URLs across serverless instances.
            hid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"roadpulse/demo/{idx}"))
            raw_bytes, ann_bytes, synth_ratio, synth_conf = generate_demo_hazard_images(
                hazard_type=item["hazard_type"],
                seed_index=idx,
                label_location=f"{item['latitude']:.4f}, {item['longitude']:.4f}",
            )
            ratio = item.get("ratio_override", synth_ratio)
            conf = item.get("conf_override", synth_conf)
            score = calculate_severity(ratio, conf, item["confirmations_count"])

            raw_url = self._write_media(settings.raw_bucket, f"{hid}_raw.jpg", raw_bytes)
            ann_url = self._write_media(settings.annotated_bucket, f"{hid}_ann.jpg", ann_bytes)
            created_at = (now - timedelta(hours=item["hours_ago"])).isoformat()

            record = {
                "id": hid,
                "hazard_type": item["hazard_type"],
                "status": item["status"],
                "latitude": item["latitude"],
                "longitude": item["longitude"],
                "severity_score": score["severity_score"],
                "priority": score["priority"],
                "ai_confidence": round(conf, 3),
                "bbox_area_ratio": round(ratio, 4),
                "ai_summary": build_fallback_summary(
                    hazard_type=item["hazard_type"],
                    bbox_area_ratio=ratio,
                    ai_confidence=conf,
                    city=item["city"],
                    ward_or_area=item["ward_or_area"],
                ),
                "confirmations_count": item["confirmations_count"],
                "raw_image_url": raw_url,
                "annotated_image_url": ann_url,
                "city": item["city"],
                "ward_or_area": item["ward_or_area"],
                "created_at": created_at,
                "updated_at": created_at,
            }
            hazards.append(record)
            reports.append(
                {
                    "id": str(uuid.uuid4()),
                    "hazard_id": hid,
                    "raw_image_url": raw_url,
                    "annotated_image_url": ann_url,
                    "note": item["note"],
                    "created_at": created_at,
                }
            )

        self.data = {"hazards": hazards, "reports": reports}
        self._save()
        logger.info("Seeded %d demo hazards with synthetic before/after imagery.", len(hazards))

    def upload_images(self, raw_bytes: bytes, annotated_bytes: bytes) -> Tuple[str, str]:
        file_id = str(uuid.uuid4())
        raw_url = self._write_media(settings.raw_bucket, f"{file_id}_raw.jpg", raw_bytes)
        ann_url = self._write_media(settings.annotated_bucket, f"{file_id}_ann.jpg", annotated_bytes)
        return raw_url, ann_url

    def find_nearby_hazard(
        self,
        lat: float,
        lon: float,
        hazard_type: str,
        radius_meters: float = 20.0,
    ) -> Optional[Dict[str, Any]]:
        closest: Optional[Tuple[float, Dict[str, Any]]] = None
        for row in self.data["hazards"]:
            if row["hazard_type"] != hazard_type:
                continue
            if row["status"] not in ("open", "verified"):
                continue
            dist = haversine_meters(lat, lon, row["latitude"], row["longitude"])
            if dist <= radius_meters:
                if closest is None or dist < closest[0]:
                    closest = (dist, row)
        return closest[1] if closest else None

    def submit_hazard(
        self,
        hazard_type: str,
        latitude: float,
        longitude: float,
        bbox_area_ratio: float,
        ai_confidence: float,
        ai_summary: str,
        raw_image_url: str,
        annotated_image_url: str,
        note: str = "",
        city: str = "",
        ward_or_area: str = "",
    ) -> Tuple[Dict[str, Any], bool]:
        existing = self.find_nearby_hazard(
            lat=latitude,
            lon=longitude,
            hazard_type=hazard_type,
            radius_meters=settings.dedup_radius_meters,
        )
        now = _utcnow_iso()

        if existing is not None:
            existing["confirmations_count"] = int(existing.get("confirmations_count", 1)) + 1
            # Keep the higher visual severity evidence when merging duplicates
            existing["bbox_area_ratio"] = round(
                max(float(existing.get("bbox_area_ratio", 0.0)), bbox_area_ratio), 4
            )
            existing["ai_confidence"] = round(
                max(float(existing.get("ai_confidence", 0.0)), ai_confidence), 3
            )
            if existing["confirmations_count"] >= 3 and existing["status"] == "open":
                existing["status"] = "verified"

            score = calculate_severity(
                bbox_area_ratio=existing["bbox_area_ratio"],
                ai_confidence=existing["ai_confidence"],
                confirmations_count=existing["confirmations_count"],
            )
            existing["severity_score"] = score["severity_score"]
            existing["priority"] = score["priority"]
            existing["updated_at"] = now

            self.data["reports"].append(
                {
                    "id": str(uuid.uuid4()),
                    "hazard_id": existing["id"],
                    "raw_image_url": raw_image_url,
                    "annotated_image_url": annotated_image_url,
                    "note": note,
                    "created_at": now,
                }
            )
            self._save()
            return _enrich_hazard(existing), True

        score = calculate_severity(
            bbox_area_ratio=bbox_area_ratio,
            ai_confidence=ai_confidence,
            confirmations_count=1,
        )
        hid = str(uuid.uuid4())
        record = {
            "id": hid,
            "hazard_type": hazard_type,
            "status": "open",
            "latitude": latitude,
            "longitude": longitude,
            "severity_score": score["severity_score"],
            "priority": score["priority"],
            "ai_confidence": round(ai_confidence, 3),
            "bbox_area_ratio": round(bbox_area_ratio, 4),
            "ai_summary": ai_summary,
            "confirmations_count": 1,
            "raw_image_url": raw_image_url,
            "annotated_image_url": annotated_image_url,
            "city": city or settings.default_city,
            "ward_or_area": ward_or_area,
            "created_at": now,
            "updated_at": now,
        }
        self.data["hazards"].insert(0, record)
        self.data["reports"].append(
            {
                "id": str(uuid.uuid4()),
                "hazard_id": hid,
                "raw_image_url": raw_image_url,
                "annotated_image_url": annotated_image_url,
                "note": note,
                "created_at": now,
            }
        )
        self._save()
        return _enrich_hazard(record), False

    def list_hazards(
        self,
        hazard_type: Optional[str] = None,
        priority: Optional[str] = None,
        status: Optional[str] = None,
        city: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        results = []
        for row in self.data["hazards"]:
            if hazard_type and hazard_type != "all" and row["hazard_type"] != hazard_type:
                continue
            if priority and priority != "all" and row["priority"].upper() != priority.upper():
                continue
            if status and status != "all" and row["status"].lower() != status.lower():
                continue
            if city and city.strip() and city.strip().lower() not in row.get("city", "").lower():
                continue
            results.append(_enrich_hazard(row))
        results.sort(key=lambda r: (r["status"] == "resolved", -r["severity_score"], r["created_at"]))
        return results

    def get_hazard(self, hazard_id: str) -> Optional[Dict[str, Any]]:
        for row in self.data["hazards"]:
            if row["id"] == hazard_id:
                enriched = _enrich_hazard(row)
                enriched["reports"] = [
                    r for r in self.data["reports"] if r["hazard_id"] == hazard_id
                ]
                return enriched
        return None

    def confirm_hazard(self, hazard_id: str) -> Optional[Dict[str, Any]]:
        for row in self.data["hazards"]:
            if row["id"] == hazard_id:
                row["confirmations_count"] = int(row.get("confirmations_count", 1)) + 1
                if row["confirmations_count"] >= 3 and row["status"] == "open":
                    row["status"] = "verified"
                score = calculate_severity(
                    bbox_area_ratio=float(row.get("bbox_area_ratio", 0.0)),
                    ai_confidence=float(row.get("ai_confidence", 0.0)),
                    confirmations_count=row["confirmations_count"],
                )
                row["severity_score"] = score["severity_score"]
                row["priority"] = score["priority"]
                row["updated_at"] = _utcnow_iso()
                self._save()
                return _enrich_hazard(row)
        return None

    def resolve_hazard(self, hazard_id: str) -> Optional[Dict[str, Any]]:
        for row in self.data["hazards"]:
            if row["id"] == hazard_id:
                row["status"] = "resolved"
                row["updated_at"] = _utcnow_iso()
                self._save()
                return _enrich_hazard(row)
        return None


class SupabaseRepository:
    """Production Supabase (PostgreSQL + PostGIS + Storage) repository."""

    def __init__(self) -> None:
        from supabase import create_client  # type: ignore

        self.client = create_client(settings.supabase_url, settings.supabase_service_role_key)
        logger.info("Connected to Supabase PostGIS backend at %s", settings.supabase_url)

    def upload_images(self, raw_bytes: bytes, annotated_bytes: bytes) -> Tuple[str, str]:
        file_id = str(uuid.uuid4())
        raw_path = f"{file_id}_raw.jpg"
        ann_path = f"{file_id}_ann.jpg"

        self.client.storage.from_(settings.raw_bucket).upload(
            path=raw_path,
            file=raw_bytes,
            file_options={"content-type": "image/jpeg", "upsert": "true"},
        )
        self.client.storage.from_(settings.annotated_bucket).upload(
            path=ann_path,
            file=annotated_bytes,
            file_options={"content-type": "image/jpeg", "upsert": "true"},
        )

        raw_url = self.client.storage.from_(settings.raw_bucket).get_public_url(raw_path)
        ann_url = self.client.storage.from_(settings.annotated_bucket).get_public_url(ann_path)
        return raw_url, ann_url

    def find_nearby_hazard(
        self,
        lat: float,
        lon: float,
        hazard_type: str,
        radius_meters: float = 20.0,
    ) -> Optional[Dict[str, Any]]:
        res = self.client.rpc(
            "find_nearby_hazard",
            {
                "lat": lat,
                "lon": lon,
                "h_type": hazard_type,
                "radius_meters": radius_meters,
            },
        ).execute()
        rows = res.data or []
        return rows[0] if rows else None

    def submit_hazard(
        self,
        hazard_type: str,
        latitude: float,
        longitude: float,
        bbox_area_ratio: float,
        ai_confidence: float,
        ai_summary: str,
        raw_image_url: str,
        annotated_image_url: str,
        note: str = "",
        city: str = "",
        ward_or_area: str = "",
    ) -> Tuple[Dict[str, Any], bool]:
        existing = self.find_nearby_hazard(
            lat=latitude,
            lon=longitude,
            hazard_type=hazard_type,
            radius_meters=settings.dedup_radius_meters,
        )

        if existing is not None:
            new_count = int(existing.get("confirmations_count", 1)) + 1
            best_ratio = round(max(float(existing.get("bbox_area_ratio", 0.0)), bbox_area_ratio), 4)
            best_conf = round(max(float(existing.get("ai_confidence", 0.0)), ai_confidence), 3)
            new_status = "verified" if (new_count >= 3 and existing["status"] == "open") else existing["status"]
            score = calculate_severity(best_ratio, best_conf, new_count)

            updated = (
                self.client.table("hazards")
                .update(
                    {
                        "confirmations_count": new_count,
                        "bbox_area_ratio": best_ratio,
                        "ai_confidence": best_conf,
                        "severity_score": score["severity_score"],
                        "priority": score["priority"],
                        "status": new_status,
                    }
                )
                .eq("id", existing["id"])
                .execute()
            )
            self.client.table("hazard_reports").insert(
                {
                    "hazard_id": existing["id"],
                    "raw_image_url": raw_image_url,
                    "annotated_image_url": annotated_image_url,
                    "note": note,
                }
            ).execute()
            row = (updated.data or [existing])[0]
            return _enrich_hazard(row), True

        score = calculate_severity(bbox_area_ratio, ai_confidence, 1)
        inserted = (
            self.client.table("hazards")
            .insert(
                {
                    "hazard_type": hazard_type,
                    "status": "open",
                    "latitude": latitude,
                    "longitude": longitude,
                    "severity_score": score["severity_score"],
                    "priority": score["priority"],
                    "ai_confidence": round(ai_confidence, 3),
                    "bbox_area_ratio": round(bbox_area_ratio, 4),
                    "ai_summary": ai_summary,
                    "confirmations_count": 1,
                    "raw_image_url": raw_image_url,
                    "annotated_image_url": annotated_image_url,
                    "city": city or settings.default_city,
                    "ward_or_area": ward_or_area,
                }
            )
            .execute()
        )
        row = inserted.data[0]
        self.client.table("hazard_reports").insert(
            {
                "hazard_id": row["id"],
                "raw_image_url": raw_image_url,
                "annotated_image_url": annotated_image_url,
                "note": note,
            }
        ).execute()
        return _enrich_hazard(row), False

    def list_hazards(
        self,
        hazard_type: Optional[str] = None,
        priority: Optional[str] = None,
        status: Optional[str] = None,
        city: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        query = self.client.table("hazards").select("*")
        if hazard_type and hazard_type != "all":
            query = query.eq("hazard_type", hazard_type)
        if priority and priority != "all":
            query = query.eq("priority", priority.upper())
        if status and status != "all":
            query = query.eq("status", status.lower())
        if city and city.strip():
            query = query.ilike("city", f"%{city.strip()}%")
        res = query.order("severity_score", desc=True).order("created_at", desc=True).execute()
        return [_enrich_hazard(r) for r in (res.data or [])]

    def get_hazard(self, hazard_id: str) -> Optional[Dict[str, Any]]:
        res = self.client.table("hazards").select("*").eq("id", hazard_id).limit(1).execute()
        rows = res.data or []
        if not rows:
            return None
        enriched = _enrich_hazard(rows[0])
        reps = (
            self.client.table("hazard_reports")
            .select("*")
            .eq("hazard_id", hazard_id)
            .order("created_at", desc=True)
            .execute()
        )
        enriched["reports"] = reps.data or []
        return enriched

    def confirm_hazard(self, hazard_id: str) -> Optional[Dict[str, Any]]:
        existing = self.get_hazard(hazard_id)
        if not existing:
            return None
        new_count = int(existing.get("confirmations_count", 1)) + 1
        score = calculate_severity(
            bbox_area_ratio=float(existing.get("bbox_area_ratio", 0.0)),
            ai_confidence=float(existing.get("ai_confidence", 0.0)),
            confirmations_count=new_count,
        )
        new_status = "verified" if (new_count >= 3 and existing["status"] == "open") else existing["status"]
        updated = (
            self.client.table("hazards")
            .update(
                {
                    "confirmations_count": new_count,
                    "severity_score": score["severity_score"],
                    "priority": score["priority"],
                    "status": new_status,
                }
            )
            .eq("id", hazard_id)
            .execute()
        )
        return _enrich_hazard(updated.data[0]) if updated.data else None

    def resolve_hazard(self, hazard_id: str) -> Optional[Dict[str, Any]]:
        updated = (
            self.client.table("hazards")
            .update({"status": "resolved"})
            .eq("id", hazard_id)
            .execute()
        )
        return _enrich_hazard(updated.data[0]) if updated.data else None


def get_repository():
    if settings.demo_mode:
        return DemoRepository()
    try:
        return SupabaseRepository()
    except Exception as exc:
        logger.warning("Falling back to DemoRepository because Supabase init failed: %s", exc)
        return DemoRepository()


repository = get_repository()
