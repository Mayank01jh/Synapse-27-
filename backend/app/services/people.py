"""Small helpers for describing the other side of a conversation or deal."""

from app.db.mongo import get_db
from app.models.constants import ENTITY_TYPES
from app.services import profiles


def brief_from_profile(profile: dict | None, user_id: str, role: str = "") -> dict:
    if not profile:
        return {"user_id": user_id, "name": "Member", "kind": role, "verified": False}
    return {
        "user_id": user_id,
        "name": profile["display_name"],
        "brand_name": profile.get("brand_name"),
        "kind": profile.get("kind", role),
        "entity_type": profile.get("entity_type", ""),
        "entity_label": ENTITY_TYPES.get(profile.get("entity_type", ""), ""),
        "city": profile.get("city", ""),
        "logo_upload_id": profile.get("logo_upload_id"),
        "verified": profiles.is_verified(profile),
    }


async def brief(user_id: str) -> dict:
    profile = await profiles.get_profile(user_id)
    if profile:
        return brief_from_profile(profile, user_id)
    from app.core.utils import oid

    user = await get_db().users.find_one({"_id": oid(user_id, "User")})
    return {"user_id": user_id, "name": (user or {}).get("full_name", "Member"), "kind": (user or {}).get("role", ""), "verified": False}
