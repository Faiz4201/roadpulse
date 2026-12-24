"""Limited authentication and job transport for the owner's local Ollama worker."""
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from accounts import table
from db import repository

router = APIRouter(prefix="/api")
WORKER_PATHS = frozenset(("/api/worker/claim", "/api/worker/finish"))


def worker_hash(request: Request) -> str:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not 40 <= len(token) <= 100:
        raise HTTPException(401, "Worker key required.")
    return hashlib.sha256(token.encode()).hexdigest()


@router.get("/admin/worker")
def status():
    rows = table("worker").select("expires,last_seen").eq("id", 1).limit(1).execute().data
    now = datetime.now(timezone.utc)
    row = rows[0] if rows else None
    enabled = bool(row and datetime.fromisoformat(row["expires"]) > now)
    last_seen = row.get("last_seen") if row else None
    online = bool(enabled and last_seen and now - datetime.fromisoformat(last_seen) < timedelta(minutes=3))
    return {"enabled": enabled, "online": online, "last_seen": last_seen}


@router.post("/admin/worker/pair")
def pair():
    token = secrets.token_urlsafe(48)
    expires = datetime.now(timezone.utc) + timedelta(days=365)
    table("worker").upsert({"id": 1, "token_hash": hashlib.sha256(token.encode()).hexdigest(),
                            "expires": expires.isoformat(), "last_seen": None}).execute()
    return {"key": token, "expires": expires.isoformat()}


@router.post("/admin/worker/revoke")
def revoke():
    table("worker").delete().eq("id", 1).execute()
    return {"ok": True}


class Verdict(BaseModel):
    match: Literal["likely", "unlikely", "uncertain"]
    priority: Literal["low", "medium", "high", "uncertain"]
    reason: str = Field(min_length=1, max_length=350)


class Finish(BaseModel):
    id: UUID
    lease: UUID
    decision: Verdict


@router.post("/worker/claim")
def claim(request: Request):
    result = repository.client.rpc("rp_worker_claim_v2", {"worker_hash": worker_hash(request)}).execute().data
    if result.get("status") == "unauthorized":
        raise HTTPException(401, "Worker key expired or revoked.")
    return result


@router.post("/worker/finish")
def finish(request: Request, payload: Finish):
    decision = payload.decision.model_dump()
    if decision["match"] != "likely":
        decision["priority"] = "uncertain"
    result = repository.client.rpc("rp_worker_finish_v2", {
        "worker_hash": worker_hash(request), "qid": str(payload.id), "lease": str(payload.lease),
        "decision": decision}).execute().data
    if result == "unauthorized":
        raise HTTPException(401, "Worker key expired or revoked.")
    return {"status": result}
