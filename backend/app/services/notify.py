from bson import ObjectId

from app.core.config import settings
from app.core.utils import oid, to_api, utcnow
from app.db.mongo import get_db
from app.services.mailer import send_email
from app.services.realtime import manager


async def notify(
    user_id: str | ObjectId,
    kind: str,
    title: str,
    body: str = "",
    link: str = "",
    email: bool = False,
) -> None:
    """Store an in-app notification, push it over WebSocket and optionally email it."""
    uid = str(user_id)
    doc = {
        "user_id": uid,
        "kind": kind,
        "title": title,
        "body": body,
        "link": link,
        "read": False,
        "created_at": utcnow(),
    }
    res = await get_db().notifications.insert_one(doc)
    doc["_id"] = res.inserted_id
    await manager.push(uid, {"type": "notification", "notification": _jsonable(to_api(doc))})
    if email:
        user = await get_db().users.find_one({"_id": oid(uid, "User")})
        if user:
            url = f"{settings.frontend_url}{link}" if link else settings.frontend_url
            await send_email(user["email"], f"{settings.app_name}: {title}", f"{title}\n\n{body}\n\nOpen: {url}\n")


def _jsonable(doc: dict) -> dict:
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in doc.items()}
