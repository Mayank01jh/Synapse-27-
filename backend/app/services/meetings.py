import secrets
from datetime import timedelta

from app.core.config import settings
from app.core.errors import bad_request, forbidden, not_found
from app.core.utils import ensure_utc, oid, to_api, utcnow
from app.db.mongo import get_db
from app.models.constants import MEETING_MODES
from app.schemas.connection import MeetingIn
from app.services import connections as conns
from app.services import people
from app.services.notify import notify


async def propose(user: dict, connection_id: str, data: MeetingIn) -> dict:
    conn = await conns.get_accepted(connection_id, user["id"])
    if data.mode not in MEETING_MODES:
        raise bad_request("Choose video, in person or phone")
    if data.starts_at <= utcnow():
        raise bad_request("Pick a time in the future")
    if data.mode == "in_person" and not data.location:
        raise bad_request("Add the place where you will meet")
    link = f"{settings.jitsi_base_url.rstrip('/')}/SponsorSetu-{secrets.token_hex(6)}" if data.mode == "video" else None
    doc = {
        "connection_id": connection_id,
        "title": data.title,
        "agenda": data.agenda,
        "starts_at": data.starts_at,
        "ends_at": data.starts_at + timedelta(minutes=data.duration_min),
        "duration_min": data.duration_min,
        "mode": data.mode,
        "location": data.location,
        "link": link,
        "status": "proposed",
        "proposed_by": user["id"],
        "participants": [conn["requester_id"], conn["recipient_id"]],
        "created_at": utcnow(),
    }
    res = await get_db().meetings.insert_one(doc)
    doc["_id"] = res.inserted_id
    await notify(
        conns.other_id(conn, user["id"]),
        "meeting_proposed",
        f"Meeting proposed: {data.title}",
        data.starts_at.strftime("%d %b %Y, %H:%M UTC"),
        f"/messages/{connection_id}",
        email=True,
    )
    return doc


async def get_for_member(meeting_id: str, user_id: str) -> dict:
    m = await get_db().meetings.find_one({"_id": oid(meeting_id, "Meeting")})
    if not m or user_id not in m["participants"]:
        raise not_found("Meeting not found")
    return m


async def act(user: dict, meeting_id: str, action: str) -> dict:
    m = await get_for_member(meeting_id, user["id"])
    st = m["status"]
    if action == "confirm":
        if st != "proposed" or m["proposed_by"] == user["id"]:
            raise bad_request("Only the other person can confirm a proposed meeting")
        new = "confirmed"
    elif action == "decline":
        if st != "proposed" or m["proposed_by"] == user["id"]:
            raise bad_request("Only the other person can decline a proposed meeting")
        new = "declined"
    elif action == "cancel":
        if st not in ("proposed", "confirmed"):
            raise bad_request("This meeting can no longer be cancelled")
        new = "cancelled"
    elif action == "complete":
        if st != "confirmed":
            raise bad_request("Only confirmed meetings can be marked complete")
        new = "completed"
    else:
        raise bad_request("Unknown action")
    await get_db().meetings.update_one({"_id": m["_id"]}, {"$set": {"status": new, "updated_at": utcnow()}})
    other = next(p for p in m["participants"] if p != user["id"])
    if action != "complete":
        await notify(other, f"meeting_{new}", f"Meeting {new}: {m['title']}", "", f"/messages/{m['connection_id']}")
    return await get_db().meetings.find_one({"_id": m["_id"]})


async def meeting_out(m: dict, user_id: str) -> dict:
    out = to_api({k: v for k, v in m.items() if k != "participants"})
    other = next((p for p in m["participants"] if p != user_id), None)
    out["other"] = await people.brief(other) if other else None
    out["starts_at"] = ensure_utc(m["starts_at"])
    out["ends_at"] = ensure_utc(m["ends_at"])
    return out


def ics(m: dict) -> str:
    def stamp(dt):
        return ensure_utc(dt).strftime("%Y%m%dT%H%M%SZ")

    def esc(t: str) -> str:
        return (t or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")

    where = m.get("link") or m.get("location") or ""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SponsorSetu//Meetings//EN",
        "BEGIN:VEVENT",
        f"UID:{m['_id']}@sponsorsetu",
        f"DTSTAMP:{stamp(utcnow())}",
        f"DTSTART:{stamp(m['starts_at'])}",
        f"DTEND:{stamp(m['ends_at'])}",
        f"SUMMARY:{esc(m['title'])}",
        f"DESCRIPTION:{esc((m.get('agenda') or '') + (chr(10) + where if where else ''))}",
        f"LOCATION:{esc(where)}",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return "\r\n".join(lines) + "\r\n"


# ---------------- notes ----------------
async def create_note(user: dict, connection_id: str, title: str, body: str, visibility: str, meeting_id: str | None) -> dict:
    await conns.get_accepted(connection_id, user["id"])
    if meeting_id:
        m = await get_for_member(meeting_id, user["id"])
        if m["connection_id"] != connection_id:
            raise bad_request("That meeting belongs to another conversation")
    now = utcnow()
    doc = {
        "connection_id": connection_id,
        "meeting_id": meeting_id,
        "author_id": user["id"],
        "title": title,
        "body": body,
        "visibility": visibility,
        "created_at": now,
        "updated_at": now,
    }
    res = await get_db().notes.insert_one(doc)
    doc["_id"] = res.inserted_id
    if visibility == "shared":
        conn = await conns.get_for_member(connection_id, user["id"])
        await notify(conns.other_id(conn, user["id"]), "note_shared", f"Shared note: {title}", "", f"/messages/{connection_id}")
    return doc


async def list_notes(user: dict, connection_id: str, meeting_id: str | None) -> list[dict]:
    await conns.get_for_member(connection_id, user["id"])
    flt: dict = {
        "connection_id": connection_id,
        "$or": [{"visibility": "shared"}, {"author_id": user["id"]}],
    }
    if meeting_id:
        flt["meeting_id"] = meeting_id
    docs = await get_db().notes.find(flt).sort([("updated_at", -1)]).to_list(300)
    return docs


def note_out(n: dict, user_id: str) -> dict:
    out = to_api(n)
    out["mine"] = n["author_id"] == user_id
    out["created_at"] = ensure_utc(n["created_at"])
    out["updated_at"] = ensure_utc(n["updated_at"])
    return out


async def update_note(user: dict, note_id: str, title: str, body: str, visibility: str) -> dict:
    n = await get_db().notes.find_one({"_id": oid(note_id, "Note")})
    if not n or n["author_id"] != user["id"]:
        raise not_found("Note not found") if not n else forbidden("Only the author can edit a note")
    await get_db().notes.update_one(
        {"_id": n["_id"]}, {"$set": {"title": title, "body": body, "visibility": visibility, "updated_at": utcnow()}}
    )
    return await get_db().notes.find_one({"_id": n["_id"]})


async def delete_note(user: dict, note_id: str) -> None:
    n = await get_db().notes.find_one({"_id": oid(note_id, "Note")})
    if not n or n["author_id"] != user["id"]:
        raise not_found("Note not found")
    await get_db().notes.delete_one({"_id": n["_id"]})
