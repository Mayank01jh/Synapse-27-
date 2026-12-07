from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, WebSocket, WebSocketDisconnect

from app.core.config import settings
from app.core.ratelimit import rate_limit
from app.core.security import ACCESS_COOKIE, current_user, user_from_token, verified_email_user
from app.db.mongo import get_db
from app.schemas.common import Ok
from app.schemas.connection import (
    ConnectionIn,
    ConnectionOut,
    MeetingIn,
    MeetingOut,
    MessageIn,
    MessageOut,
    NoteIn,
    NoteOut,
)
from app.services import chat, meetings
from app.services import connections as svc
from app.services.realtime import manager

router = APIRouter(tags=["connections"])


@router.post("/connections", response_model=ConnectionOut, status_code=201, dependencies=[Depends(rate_limit("conn", 30, 3600))])
async def request_connection(body: ConnectionIn, user: dict = Depends(verified_email_user)):
    conn = await svc.create_request(user, body.recipient_id, body.message, body.event_id)
    return await svc.connection_out(conn, user["id"])


@router.get("/connections", response_model=list[ConnectionOut])
async def list_connections(
    box: Literal["all", "incoming", "outgoing", "accepted"] = "all",
    user: dict = Depends(current_user),
):
    uid = user["id"]
    flt: dict = {"$or": [{"requester_id": uid}, {"recipient_id": uid}], "status": {"$in": ["pending", "accepted", "declined", "blocked"]}}
    if box == "incoming":
        flt = {"recipient_id": uid, "status": "pending"}
    elif box == "outgoing":
        flt = {"requester_id": uid, "status": "pending"}
    elif box == "accepted":
        flt["status"] = "accepted"
    docs = await get_db().connections.find(flt).sort([("created_at", -1)]).to_list(300)
    # Declined requests are hidden from the person who declined unless they blocked.
    docs = [d for d in docs if not (d["status"] == "declined" and d["recipient_id"] == uid)]
    out = [await svc.connection_out(d, uid) for d in docs]
    if box in ("all", "accepted"):
        out.sort(key=lambda c: (c["last_message_at"] or c["responded_at"] or c["created_at"]), reverse=True)
    return out


@router.get("/connections/{connection_id}", response_model=ConnectionOut)
async def get_connection(connection_id: str, user: dict = Depends(current_user)):
    return await svc.connection_out(await svc.get_for_member(connection_id, user["id"]), user["id"])


# ---------------- chat ----------------
@router.get("/connections/{connection_id}/messages", response_model=list[MessageOut])
async def messages(connection_id: str, before: str | None = None, limit: int = Query(default=40, ge=1, le=100), user: dict = Depends(current_user)):
    return await chat.history(user, connection_id, before, limit)


@router.post("/connections/{connection_id}/messages", response_model=MessageOut, status_code=201, dependencies=[Depends(rate_limit("msg", 60, 60))])
async def send_message(connection_id: str, body: MessageIn, user: dict = Depends(verified_email_user)):
    return await chat.send(user, connection_id, body.body, body.attachment_id)


@router.post("/connections/{connection_id}/read", response_model=Ok)
async def read_messages(connection_id: str, user: dict = Depends(current_user)):
    await chat.mark_read(user, connection_id)
    return Ok()


# ---------------- meetings ----------------
@router.get("/connections/{connection_id}/meetings", response_model=list[MeetingOut])
async def list_meetings(connection_id: str, user: dict = Depends(current_user)):
    await svc.get_for_member(connection_id, user["id"])
    docs = await get_db().meetings.find({"connection_id": connection_id}).sort([("starts_at", 1)]).to_list(200)
    return [await meetings.meeting_out(m, user["id"]) for m in docs]


@router.post("/connections/{connection_id}/meetings", response_model=MeetingOut, status_code=201)
async def propose_meeting(connection_id: str, body: MeetingIn, user: dict = Depends(verified_email_user)):
    m = await meetings.propose(user, connection_id, body)
    return await meetings.meeting_out(m, user["id"])


@router.get("/me/meetings", response_model=list[MeetingOut])
async def my_meetings(user: dict = Depends(current_user)):
    docs = await get_db().meetings.find({"participants": user["id"], "status": {"$in": ["proposed", "confirmed"]}}).sort([("starts_at", 1)]).to_list(100)
    return [await meetings.meeting_out(m, user["id"]) for m in docs]


@router.post("/meetings/{meeting_id}/{action}", response_model=MeetingOut)
async def meeting_action(meeting_id: str, action: Literal["confirm", "decline", "cancel", "complete"], user: dict = Depends(current_user)):
    m = await meetings.act(user, meeting_id, action)
    return await meetings.meeting_out(m, user["id"])


@router.get("/meetings/{meeting_id}/calendar.ics")
async def meeting_ics(meeting_id: str, user: dict = Depends(current_user)):
    m = await meetings.get_for_member(meeting_id, user["id"])
    return Response(meetings.ics(m), media_type="text/calendar", headers={"Content-Disposition": 'attachment; filename="meeting.ics"'})


# ---------------- notes ----------------
@router.get("/connections/{connection_id}/notes", response_model=list[NoteOut])
async def list_notes(connection_id: str, meeting_id: str | None = None, user: dict = Depends(current_user)):
    return [meetings.note_out(n, user["id"]) for n in await meetings.list_notes(user, connection_id, meeting_id)]


@router.post("/connections/{connection_id}/notes", response_model=NoteOut, status_code=201)
async def create_note(connection_id: str, body: NoteIn, user: dict = Depends(verified_email_user)):
    n = await meetings.create_note(user, connection_id, body.title, body.body, body.visibility, body.meeting_id)
    return meetings.note_out(n, user["id"])


@router.put("/notes/{note_id}", response_model=NoteOut)
async def update_note(note_id: str, body: NoteIn, user: dict = Depends(current_user)):
    n = await meetings.update_note(user, note_id, body.title, body.body, body.visibility)
    return meetings.note_out(n, user["id"])


@router.delete("/notes/{note_id}", response_model=Ok)
async def delete_note(note_id: str, user: dict = Depends(current_user)):
    await meetings.delete_note(user, note_id)
    return Ok()


# ---------------- notifications ----------------
@router.get("/notifications")
async def notifications(user: dict = Depends(current_user)):
    from app.core.utils import to_api

    docs = await get_db().notifications.find({"user_id": user["id"]}).sort([("created_at", -1)]).to_list(50)
    unread = await get_db().notifications.count_documents({"user_id": user["id"], "read": False})
    return {"items": to_api(docs), "unread": unread}


@router.post("/notifications/read", response_model=Ok)
async def read_notifications(user: dict = Depends(current_user)):
    await get_db().notifications.update_many({"user_id": user["id"], "read": False}, {"$set": {"read": True}})
    return Ok()


@router.post("/connections/{connection_id}/{action}", response_model=ConnectionOut)
async def respond(connection_id: str, action: Literal["accept", "decline", "withdraw", "block", "unblock"], user: dict = Depends(current_user)):
    conn = await svc.respond(user, connection_id, action)
    return await svc.connection_out(conn, user["id"])


# ---------------- realtime ----------------
@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    origin = (ws.headers.get("origin") or "").rstrip("/")
    if origin and origin not in settings.cors_origin_list:
        await ws.close(code=4403)
        return
    try:
        user = await user_from_token(ws.cookies.get(ACCESS_COOKIE))
    except Exception:
        user = None
    if not user:
        await ws.close(code=4401)
        return
    uid = user["id"]
    await manager.connect(uid, ws)
    try:
        while True:
            data = await ws.receive_json()
            if data.get("type") == "typing" and data.get("connection_id"):
                try:
                    conn = await svc.get_accepted(str(data["connection_id"]), uid)
                except Exception:
                    continue
                await manager.push(svc.other_id(conn, uid), {"type": "typing", "connection_id": str(conn["_id"])})
            elif data.get("type") == "ping":
                await ws.send_json({"type": "pong"})
    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass
    finally:
        manager.disconnect(uid, ws)


