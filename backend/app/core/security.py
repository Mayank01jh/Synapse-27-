import re
import secrets
from datetime import timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, Request, Response

from app.core.config import settings
from app.core.errors import bad_request, forbidden, unauthorized
from app.core.utils import oid, utcnow
from app.db.mongo import get_db

_hasher = PasswordHasher()
ACCESS_COOKIE = "ss_access"
REFRESH_COOKIE = "ss_refresh"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def validate_password_strength(password: str) -> None:
    if len(password) < 8 or len(password) > 128:
        raise bad_request("Password must be 8 to 128 characters", "weak_password")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        raise bad_request("Password must include at least one letter and one number", "weak_password")


def create_token(user_id: str, kind: str, expires: timedelta, jti: str | None = None) -> str:
    now = utcnow()
    claims: dict[str, Any] = {"sub": user_id, "typ": kind, "iat": now, "exp": now + expires}
    if jti:
        claims["jti"] = jti
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")


def decode_token(token: str, kind: str) -> dict:
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise unauthorized("Your session expired. Sign in again") from None
    if claims.get("typ") != kind:
        raise unauthorized()
    return claims


async def issue_session(response: Response, user_id: str, request: Request | None = None) -> None:
    """Create a refresh session (revocable) plus a short-lived access token, both as httpOnly cookies."""
    jti = secrets.token_urlsafe(24)
    expires = timedelta(days=settings.refresh_token_days)
    await get_db().sessions.insert_one(
        {
            "jti": jti,
            "user_id": user_id,
            "created_at": utcnow(),
            "expires_at": utcnow() + expires,
            "user_agent": (request.headers.get("user-agent", "")[:200] if request else ""),
        }
    )
    access = create_token(user_id, "access", timedelta(minutes=settings.access_token_minutes))
    refresh = create_token(user_id, "refresh", expires, jti=jti)
    common = {"httponly": True, "secure": settings.cookie_secure, "samesite": "lax"}
    response.set_cookie(ACCESS_COOKIE, access, max_age=settings.access_token_minutes * 60, path="/", **common)
    response.set_cookie(
        REFRESH_COOKIE, refresh, max_age=int(expires.total_seconds()), path=f"{settings.root_path}/auth", **common
    )


def clear_session_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path=f"{settings.root_path}/auth")


def _extract_token(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip()
    return request.cookies.get(ACCESS_COOKIE)


async def user_from_token(token: str | None) -> dict | None:
    if not token:
        return None
    claims = decode_token(token, "access")
    user = await get_db().users.find_one({"_id": oid(claims["sub"], "User")})
    if not user or not user.get("is_active", True):
        return None
    user["id"] = str(user["_id"])
    return user


async def current_user(request: Request) -> dict:
    user = await user_from_token(_extract_token(request))
    if not user:
        raise unauthorized()
    return user


async def optional_user(request: Request) -> dict | None:
    token = _extract_token(request)
    if not token:
        return None
    try:
        return await user_from_token(token)
    except Exception:
        return None


def require_roles(*roles: str):
    async def dep(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise forbidden("This action is not available for your account type")
        return user

    return dep


async def verified_email_user(user: dict = Depends(current_user)) -> dict:
    if not user.get("email_verified"):
        raise forbidden("Verify your email address first", "email_not_verified")
    return user


require_admin = require_roles("admin")
