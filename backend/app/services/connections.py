from datetime import timedelta

from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.utils import oid, pair_key, utcnow
from app.db.mongo import get_db
from app.services import people, profiles
from app.services.audit import audit
from app.services.notify import notify

REREQUEST_AFTER_DAYS = 14
DAILY_REQUEST_LIMIT = 20


async def create_request(user: dict, recipient_id: str, message: str, event_id: str | None) -> dict:
    db = get_db()
    uid = user["id"]
    if user["role"] not in ("sponsor", "organizer"):
        raise forbidden("Only sponsors and organisers can send connection requests")
    if recipient_id == uid:
        raise bad_request("You cannot connect with yourself")
    recipient = await db.users.find_one({"_id": oid(recipient_id, "Member")})
    if not recipient or not recipient.get("is_active", True) or recipient["role"] not in ("sponsor", "organizer"):
        raise not_found("Member not found")
    if recipient["role"] == user["role"]:
        raise bad_request("Connections are between a sponsor and an organiser")
    mine = await profiles.get_profile(uid)
    theirs = await profiles.get_profile(recipient_id)
    if not profiles.is_complete(mine):
        raise forbidden("Complete your profile before sending connection requests", "profile_incomplete")
    if not theirs or not profiles.is_complete(theirs):
        raise not_found("Member not found")

    since = utcnow() - timedelta(days=1)
    if await db.connections.count_documents({"requester_id": uid, "created_at": {"$gte": since}}) >= DAILY_REQUEST_LIMIT:
        raise bad_request("You have reached today's limit for connection requests. Try again tomorrow", "daily_limit")

    organizer_id = uid if user["role"] == "organizer" else recipient_id
    if event_id:
        ev = await db.events.find_one({"_id": oid(event_id, "Event")})
        if not ev or ev["organizer_id"] != organizer_id or ev["status"] not in ("published", "closed"):
            raise bad_request("That event is not available for this connection")

    key = pair_key(uid, recipient_id)
    existing = await db.connections.find_one({"pair": key})
    now = utcnow()
    if existing:
        st = existing["status"]
        if st == "accepted":
            raise conflict("You are already connected", "already_connected")
        if st == "blocked":
            raise forbidden("You cannot send a request to this member")
        if st == "pending":
            if existing["requester_id"] == recipient_id:
                raise conflict("This member already sent you a request. Accept it from your requests", "incoming_pending")
            raise conflict("You already sent a request. Wait for a reply", "already_pending")
        if st == "declined" and existing["requester_id"] == uid:
            responded = existing.get("responded_at") or now
            if responded.tzinfo is None:
                responded = responded.replace(tzinfo=now.tzinfo)
            if now - responded < timedelta(days=REREQUEST_AFTER_DAYS):
                raise bad_request(f"This request was declined. You can try again after {REREQUEST_AFTER_DAYS} days", "recently_declined")
        await db.connections.update_one(
            {"_id": existing["_id"]},
            {
                "$set": {
                    "status": "pending",
                    "requester_id": uid,
                    "recipient_id": recipient_id,
                    "message": message,
                    "event_id": event_id,
                    "created_at": now,
                    "responded_at": None,
                }
            },
        )
        conn = await db.connections.find_one({"_id": existing["_id"]})
    else:
        doc = {
            "pair": key,
            "requester_id": uid,
            "recipient_id": recipient_id,
            "status": "pending",
            "message": message,
            "event_id": event_id,
            "created_at": now,
            "responded_at": None,
            "last_message_at": None,
            "last_message_preview": None,
        }
        res = await db.connections.insert_one(doc)
        doc["_id"] = res.inserted_id
        conn = doc
    await notify(
        recipient_id, "connection_request", f"{mine['display_name']} wants to connect", message[:140], "/connections", email=True
    )
    await audit(uid, "connection.request", "connection", str(conn["_id"]))
    return conn


async def get_for_member(connection_id: str, user_id: str) -> dict:
    conn = await get_db().connections.find_one({"_id": oid(connection_id, "Conversation")})
    if not conn or user_id not in (conn["requester_id"], conn["recipient_id"]):
        raise not_found("Conversation not found")
    return conn


async def get_accepted(connection_id: str, user_id: str) -> dict:
    conn = await get_for_member(connection_id, user_id)
    if conn["status"] != "accepted":
        raise forbidden("You can do this once the connection request is accepted", "not_connected")
    return conn


def other_id(conn: dict, user_id: str) -> str:
    return conn["recipient_id"] if conn["requester_id"] == user_id else conn["requester_id"]


async def respond(user: dict, connection_id: str, action: str) -> dict:
    db = get_db()
    conn = await get_for_member(connection_id, user["id"])
    uid = user["id"]
    now = utcnow()
    st = conn["status"]
    if action in ("accept", "decline"):
        if st != "pending" or conn["recipient_id"] != uid:
            raise bad_request("There is no pending request for you to answer")
        new = "accepted" if action == "accept" else "declined"
        await db.connections.update_one({"_id": conn["_id"]}, {"$set": {"status": new, "responded_at": now}})
        mine = await profiles.get_profile(uid)
        title = f"{mine['display_name']} accepted your request" if new == "accepted" else "Your connection request was declined"
        await notify(conn["requester_id"], f"connection_{new}", title, "", "/connections", email=(new == "accepted"))
    elif action == "withdraw":
        if st != "pending" or conn["requester_id"] != uid:
            raise bad_request("There is no pending request to withdraw")
        await db.connections.update_one({"_id": conn["_id"]}, {"$set": {"status": "withdrawn", "responded_at": now}})
    elif action == "block":
        await db.connections.update_one(
            {"_id": conn["_id"]}, {"$set": {"status": "blocked", "blocked_by": uid, "responded_at": now}}
        )
    elif action == "unblock":
        if st != "blocked" or conn.get("blocked_by") != uid:
            raise bad_request("Nothing to unblock")
        await db.connections.update_one({"_id": conn["_id"]}, {"$set": {"status": "declined", "responded_at": now}, "$unset": {"blocked_by": ""}})
    else:
        raise bad_request("Unknown action")
    await audit(uid, f"connection.{action}", "connection", connection_id)
    return await db.connections.find_one({"_id": conn["_id"]})


async def connection_out(conn: dict, user_id: str) -> dict:
    db = get_db()
    other = other_id(conn, user_id)
    event = None
    if conn.get("event_id"):
        ev = await db.events.find_one({"_id": oid(conn["event_id"], "Event")})
        if ev:
            event = {"id": str(ev["_id"]), "title": ev["title"]}
    unread = 0
    if conn["status"] == "accepted":
        unread = await db.messages.count_documents(
            {"connection_id": str(conn["_id"]), "sender_id": {"$ne": user_id}, "read_at": None}
        )
    return {
        "id": str(conn["_id"]),
        "status": conn["status"],
        "direction": "outgoing" if conn["requester_id"] == user_id else "incoming",
        "requester_id": conn["requester_id"],
        "recipient_id": conn["recipient_id"],
        "message": conn.get("message", ""),
        "event": event,
        "other": await people.brief(other),
        "created_at": conn["created_at"],
        "responded_at": conn.get("responded_at"),
        "last_message_at": conn.get("last_message_at"),
        "last_message_preview": conn.get("last_message_preview"),
        "unread_count": unread,
        "blocked_by_me": conn["status"] == "blocked" and conn.get("blocked_by") == user_id,
    }
