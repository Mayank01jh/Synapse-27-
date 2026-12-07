from app.core.errors import bad_request, forbidden
from app.core.utils import oid, to_api, utcnow
from app.db.mongo import get_db
from app.services import connections as conns
from app.services.notify import notify
from app.services.realtime import manager


def _jsonable(doc: dict) -> dict:
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in doc.items()}


async def message_out(msg: dict) -> dict:
    out = to_api(msg)
    out["attachment"] = None
    if msg.get("attachment_id"):
        up = await get_db().uploads.find_one({"_id": oid(msg["attachment_id"], "File")})
        if up:
            out["attachment"] = {
                "id": msg["attachment_id"],
                "filename": up["filename"],
                "content_type": up["content_type"],
                "size": up["size"],
            }
    return out


async def send(user: dict, connection_id: str, body: str, attachment_id: str | None) -> dict:
    db = get_db()
    conn = await conns.get_accepted(connection_id, user["id"])
    body = (body or "").strip()
    if not body and not attachment_id:
        raise bad_request("Write a message or attach a file")
    if attachment_id:
        up = await db.uploads.find_one({"_id": oid(attachment_id, "File")})
        if not up or up["owner_id"] != user["id"] or up["kind"] != "chat_attachment" or up.get("connection_id") != connection_id:
            raise forbidden("That attachment cannot be sent here")
    doc = {
        "connection_id": connection_id,
        "sender_id": user["id"],
        "body": body,
        "attachment_id": attachment_id,
        "created_at": utcnow(),
        "read_at": None,
    }
    res = await db.messages.insert_one(doc)
    doc["_id"] = res.inserted_id
    preview = body[:120] if body else "Sent an attachment"
    await db.connections.update_one(
        {"_id": conn["_id"]}, {"$set": {"last_message_at": doc["created_at"], "last_message_preview": preview}}
    )
    out = await message_out(doc)
    recipient = conns.other_id(conn, user["id"])
    event = {"type": "message", "message": _jsonable(out)}
    await manager.push(recipient, event)
    await manager.push(user["id"], event)
    if not manager.is_online(recipient):
        await notify(recipient, "message", f"New message from {user['full_name']}", preview, f"/messages/{connection_id}")
    return out


async def history(user: dict, connection_id: str, before: str | None, limit: int) -> list[dict]:
    conn = await conns.get_for_member(connection_id, user["id"])
    if conn["status"] not in ("accepted", "blocked"):
        return []
    flt: dict = {"connection_id": connection_id}
    if before:
        flt["_id"] = {"$lt": oid(before, "Message")}
    docs = await get_db().messages.find(flt).sort([("_id", -1)]).limit(limit).to_list(limit)
    docs.reverse()
    return [await message_out(d) for d in docs]


async def mark_read(user: dict, connection_id: str) -> int:
    await conns.get_for_member(connection_id, user["id"])
    now = utcnow()
    res = await get_db().messages.update_many(
        {"connection_id": connection_id, "sender_id": {"$ne": user["id"]}, "read_at": None}, {"$set": {"read_at": now}}
    )
    return res.modified_count
