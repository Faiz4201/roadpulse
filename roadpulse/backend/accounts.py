import hashlib
import secrets
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from postgrest.exceptions import APIError
from db import repository

router = APIRouter(prefix="/api")
cookie = "rp_session"


def table(name):
    return repository.client.table("rp_" + name)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(value, salt=None):
    salt = salt or secrets.token_hex(16)
    key = hashlib.scrypt(value.encode(), salt=salt.encode(), n=2**15, r=8, p=3, maxmem=67108864)
    return salt + ":" + key.hex()


def limit(key, count, seconds=600):
    if repository.client.rpc("rp_limit", {"k": digest(key), "seconds": seconds}).execute().data > count:
        raise HTTPException(429, "Too many attempts. Please try again later.")


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,28}$")
    password: str = Field(min_length=10, max_length=128)
    name: str = Field(default="", max_length=60)


def session(request: Request):
    token = request.cookies.get(cookie)
    if token:
        rows = table("sessions").select("rp_users(id,username,name,is_admin,must_change)").eq(
            "token", digest(token)).gt("expires", datetime.now(timezone.utc).isoformat()).execute().data
        if rows:
            return rows[0]["rp_users"]
    raise HTTPException(401, "Sign in to continue.")


def issue(response, user):
    token = secrets.token_urlsafe(32)
    expiry = datetime.now(timezone.utc) + timedelta(days=7)
    table("sessions").insert({"token": digest(token), "user_id": user["id"], "expires": expiry.isoformat()}).execute()
    response.set_cookie(cookie, token, max_age=604800, secure=True, httponly=True, samesite="strict")
    return {key: user[key] for key in ("name", "username", "is_admin", "must_change")}


@router.post("/auth/{action}")
def auth(action: str, data: Credentials, request: Request, response: Response):
    username = data.username.lower()
    ip = request.headers.get("x-real-ip") or request.client.host
    limit("login:" + ip, 25)
    if action == "register":
        if not data.name.strip():
            raise HTTPException(400, "Enter your name.")
        try:
            user = table("users").insert(dict(name=data.name.strip(), username=username,
                                              password_hash=password_hash(data.password))).execute().data[0]
        except APIError as exc:
            if exc.code == "23505":
                raise HTTPException(409, "Username taken. Choose another.")
            raise
    elif action == "login":
        limit("user:" + username, 15)
        rows = table("users").select("*").eq("username", username).execute().data
        stored = rows[0]["password_hash"] if rows else "0" * 32
        if not secrets.compare_digest(password_hash(data.password, stored.split(":")[0]), stored) or not rows:
            raise HTTPException(401, "Incorrect username or password.")
        user = rows[0]
    elif action == "change":
        user = session(request)
        if not user["must_change"]:
            raise HTTPException(403)
        updated = table("users").update({"password_hash": password_hash(data.password), "must_change": False}).eq(
            "id", user["id"]).eq("must_change", True).execute().data
        if not updated:
            raise HTTPException(403)
        table("sessions").delete().eq("user_id", user["id"]).execute()
        user = updated[0]
    else:
        raise HTTPException(404)
    return issue(response, user)


@router.get("/me")
def me(request: Request):
    return session(request)


@router.post("/logout")
def logout(request: Request, response: Response):
    table("sessions").delete().eq("token", digest(request.cookies.get(cookie, ""))).execute()
    response.delete_cookie(cookie)


@router.get("/admin/queue")
def queue():
    return table("queue").select("id,created_at,state,details,verdict,hazard_id,rp_users(name,username)").order("created_at", desc=True).execute().data


@router.get("/mine")
def mine(request: Request):
    return table("queue").select("id,created_at,state,details,verdict,hazard_id").eq(
        "user_id", request.state.user["id"]).order("created_at",desc=True).execute().data


@router.post("/admin/review/{qid}")
def review(qid: str, points: int):
    if points not in (-1,25,55,85):
        raise HTTPException(400)
    repository.client.rpc("rp_review", {"qid": qid, "points": points}).execute()
    return {"ok": True}
