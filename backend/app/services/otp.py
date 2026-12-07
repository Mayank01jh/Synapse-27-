"""Six-digit one-time codes for email verification, password reset and contract signing."""

import hashlib
import hmac
import secrets
from datetime import timedelta

from app.core.config import settings
from app.core.errors import bad_request, too_many
from app.core.utils import utcnow
from app.db.mongo import get_db

MAX_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 30


def _key(user_id: str, purpose: str, ref: str = "") -> str:
    return f"{user_id}:{purpose}:{ref}"


def _digest(code: str, key: str) -> str:
    return hmac.new(settings.jwt_secret.encode(), f"{key}|{code}".encode(), hashlib.sha256).hexdigest()


async def issue(user_id: str, purpose: str, ref: str = "", ttl_minutes: int = 10) -> str:
    key = _key(user_id, purpose, ref)
    existing = await get_db().otps.find_one({"_id": key})
    now = utcnow()
    if existing:
        created = existing["created_at"]
        if created.tzinfo is None:
            created = created.replace(tzinfo=now.tzinfo)
        if (now - created).total_seconds() < RESEND_COOLDOWN_SECONDS:
            raise too_many(f"Wait {RESEND_COOLDOWN_SECONDS} seconds before asking for another code")
    code = f"{secrets.randbelow(1_000_000):06d}"
    await get_db().otps.replace_one(
        {"_id": key},
        {
            "_id": key,
            "user_id": user_id,
            "purpose": purpose,
            "digest": _digest(code, key),
            "attempts": 0,
            "created_at": now,
            "expires_at": now + timedelta(minutes=ttl_minutes),
        },
        upsert=True,
    )
    return code


async def verify(user_id: str, purpose: str, code: str, ref: str = "") -> None:
    """Raises if the code is wrong, expired or used up. Consumes the code on success."""
    key = _key(user_id, purpose, ref)
    doc = await get_db().otps.find_one({"_id": key})
    now = utcnow()
    if not doc:
        raise bad_request("No code was requested, or it has expired. Request a new one", "otp_missing")
    expires = doc["expires_at"]
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=now.tzinfo)
    if expires < now:
        await get_db().otps.delete_one({"_id": key})
        raise bad_request("This code has expired. Request a new one", "otp_expired")
    if doc["attempts"] >= MAX_ATTEMPTS:
        await get_db().otps.delete_one({"_id": key})
        raise too_many("Too many wrong codes. Request a new one")
    if not hmac.compare_digest(doc["digest"], _digest(code, key)):
        await get_db().otps.update_one({"_id": key}, {"$inc": {"attempts": 1}})
        raise bad_request("That code is not correct", "otp_invalid")
    await get_db().otps.delete_one({"_id": key})
