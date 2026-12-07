import secrets
from datetime import date

from app.core.errors import bad_request, forbidden, not_found
from app.core.utils import clamp_page, oid, regex_contains, to_api, utcnow
from app.db.mongo import get_db
from app.schemas.event import EventIn
from app.services import profiles

COUNTED_STATUSES = ["partially_signed", "executed"]
PUBLIC_STATUSES = ["published", "closed", "completed"]


async def _check_uploads(data: EventIn, owner_id: str) -> None:
    for upload_id, kind in ((data.cover_upload_id, "event_cover"), (data.brochure_upload_id, "event_brochure")):
        if not upload_id:
            continue
        up = await get_db().uploads.find_one({"_id": oid(upload_id, "File")})
        if not up or up["owner_id"] != owner_id or up["kind"] != kind:
            raise bad_request("That file was not uploaded by you")


def _build_doc(data: EventIn, previous_tiers: list[dict] | None = None) -> dict:
    prev_ids = {t["id"] for t in (previous_tiers or [])}
    tiers = []
    for t in data.tiers:
        tid = t.id if t.id in prev_ids else secrets.token_hex(4)
        tiers.append({"id": tid, "name": t.name, "amount_paise": t.amount_paise, "slots": t.slots, "benefits": t.benefits})
    return {
        "title": data.title,
        "tagline": data.tagline,
        "description": data.description,
        "category": data.category,
        "format": data.format,
        "start_date": data.start_date.isoformat(),
        "end_date": data.end_date.isoformat(),
        "venue": data.venue,
        "city": data.city,
        "state": data.state,
        "expected_footfall": data.expected_footfall,
        "audience": data.audience,
        "past_editions": data.past_editions,
        "online_reach": data.online_reach,
        "goal_paise": data.goal_paise,
        "tiers": tiers,
        "cover_upload_id": data.cover_upload_id,
        "brochure_upload_id": data.brochure_upload_id,
        "sponsorship_deadline": data.sponsorship_deadline.isoformat() if data.sponsorship_deadline else None,
        "tags": data.tags,
        "website": data.website,
        "updated_at": utcnow(),
    }


async def create_event(user: dict, data: EventIn) -> dict:
    await _check_uploads(data, user["id"])
    doc = _build_doc(data)
    doc.update({"organizer_id": user["id"], "status": "draft", "views": 0, "created_at": utcnow()})
    res = await get_db().events.insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


async def get_owned_event(user: dict, event_id: str) -> dict:
    ev = await get_db().events.find_one({"_id": oid(event_id, "Event")})
    if not ev:
        raise not_found("Event not found")
    if ev["organizer_id"] != user["id"]:
        raise forbidden("This is not your event")
    return ev


async def update_event(user: dict, event_id: str, data: EventIn) -> dict:
    ev = await get_owned_event(user, event_id)
    if ev["status"] in ("completed", "cancelled"):
        raise bad_request("This event can no longer be edited", "event_locked")
    await _check_uploads(data, user["id"])
    doc = _build_doc(data, ev.get("tiers"))
    locked = await get_db().contracts.count_documents(
        {"event_id": str(ev["_id"]), "status": {"$in": ["pending_review", "ready_to_sign", *COUNTED_STATUSES]}}
    )
    if locked:
        # Sponsors are mid-deal or signed: protect what they agreed to.
        for key in ("title", "start_date", "end_date", "venue", "city", "state"):
            doc[key] = ev[key]
        taken_ids = {
            c["tier_id"]
            async for c in get_db().contracts.find(
                {"event_id": str(ev["_id"]), "status": {"$in": ["pending_review", "ready_to_sign", *COUNTED_STATUSES]}}
            )
            if c.get("tier_id")
        }
        old = {t["id"]: t for t in ev.get("tiers", [])}
        doc["tiers"] = [old[t["id"]] if t["id"] in taken_ids and t["id"] in old else t for t in doc["tiers"]]
        for tid in taken_ids - {t["id"] for t in doc["tiers"]}:
            if tid in old:
                doc["tiers"].append(old[tid])
    await get_db().events.update_one({"_id": ev["_id"]}, {"$set": doc})
    return await get_db().events.find_one({"_id": ev["_id"]})


async def publish_event(user: dict, event_id: str) -> dict:
    ev = await get_owned_event(user, event_id)
    profile = await profiles.get_profile(user["id"])
    if not profiles.is_verified(profile):
        raise forbidden(
            "Only verified organisers can publish events. Submit your documents under Verification",
            "not_verified",
        )
    if ev["status"] not in ("draft", "suspended", "closed"):
        raise bad_request("This event cannot be published from its current state")
    if ev["start_date"] < date.today().isoformat():
        raise bad_request("The event date has already passed. Update the dates first")
    if not ev.get("tiers"):
        raise bad_request("Add at least one sponsorship package before publishing", "no_tiers")
    await get_db().events.update_one({"_id": ev["_id"]}, {"$set": {"status": "published", "updated_at": utcnow()}})
    return await get_db().events.find_one({"_id": ev["_id"]})


async def set_status(user: dict, event_id: str, status: str) -> dict:
    ev = await get_owned_event(user, event_id)
    allowed = {
        "closed": ("published",),
        "completed": ("published", "closed"),
        "cancelled": ("draft", "published", "closed", "suspended"),
        "draft": ("published", "closed", "suspended"),
    }
    if ev["status"] not in allowed[status]:
        raise bad_request("That change is not possible from the current state")
    if status == "cancelled":
        active = await get_db().contracts.count_documents(
            {"event_id": str(ev["_id"]), "status": {"$in": ["partially_signed", "executed"]}}
        )
        if active:
            raise bad_request(
                "This event has signed sponsorship contracts. Cancel those contracts first so refunds are handled",
                "has_contracts",
            )
    await get_db().events.update_one({"_id": ev["_id"]}, {"$set": {"status": status, "updated_at": utcnow()}})
    return await get_db().events.find_one({"_id": ev["_id"]})


async def delete_draft(user: dict, event_id: str) -> None:
    ev = await get_owned_event(user, event_id)
    if ev["status"] != "draft":
        raise bad_request("Only drafts can be deleted. Cancel a published event instead")
    await get_db().events.delete_one({"_id": ev["_id"]})


async def event_out(ev: dict, viewer_id: str | None = None) -> dict:
    db = get_db()
    eid = str(ev["_id"])
    profile = await profiles.get_profile(ev["organizer_id"])
    contracts = [
        c
        async for c in db.contracts.find({"event_id": eid, "status": {"$in": COUNTED_STATUSES}}, {"tier_id": 1, "amount_paise": 1, "status": 1})
    ]
    taken: dict[str, int] = {}
    for c in contracts:
        if c.get("tier_id"):
            taken[c["tier_id"]] = taken.get(c["tier_id"], 0) + 1
    tiers = []
    for t in ev.get("tiers", []):
        n = taken.get(t["id"], 0)
        tiers.append({**t, "slots_taken": n, "slots_left": max(0, t["slots"] - n)})
    out = to_api(ev)
    out["tiers"] = tiers
    out["raised_paise"] = sum(c["amount_paise"] for c in contracts if c["status"] == "executed")
    out["sponsors_count"] = len(contracts)
    if profile:
        out["organizer"] = {
            "user_id": profile["user_id"],
            "name": profile["display_name"],
            "brand_name": profile.get("brand_name"),
            "verified": profiles.is_verified(profile),
            "city": profile.get("city", ""),
            "logo_upload_id": profile.get("logo_upload_id"),
            "entity_type": profile.get("entity_type", ""),
        }
    out["saved"] = bool(viewer_id and await db.saved_events.find_one({"user_id": viewer_id, "event_id": eid}))
    return out


async def search_events(
    *,
    q: str | None,
    category: str | None,
    state: str | None,
    city: str | None,
    date_from: str | None,
    date_to: str | None,
    min_footfall: int | None,
    max_package_paise: int | None,
    include_past: bool,
    organizer_id: str | None = None,
    sort: str,
    page: int,
    page_size: int,
    viewer_id: str | None,
) -> dict:
    flt: dict = {"status": "published"}
    today = date.today().isoformat()
    if not include_past:
        flt["end_date"] = {"$gte": today}
    if organizer_id:
        flt["organizer_id"] = organizer_id
    if category:
        flt["category"] = category
    if state:
        flt["state"] = state
    if city:
        flt["city"] = regex_contains(city)
    rng: dict = {}
    if date_from:
        rng["$gte"] = date_from
    if date_to:
        rng["$lte"] = date_to
    if rng:
        flt["start_date"] = rng
    if min_footfall:
        flt["expected_footfall"] = {"$gte": min_footfall}
    if max_package_paise:
        flt["tiers"] = {"$elemMatch": {"amount_paise": {"$lte": max_package_paise}}}
    if q:
        rx = regex_contains(q)
        flt["$or"] = [{"title": rx}, {"description": rx}, {"city": rx}, {"tags": rx}, {"tagline": rx}]

    order = {
        "soonest": [("start_date", 1)],
        "newest": [("created_at", -1)],
        "footfall": [("expected_footfall", -1)],
    }.get(sort, [("start_date", 1)])
    page, page_size, skip = clamp_page(page, page_size, 48)
    db = get_db()
    total = await db.events.count_documents(flt)
    docs = await db.events.find(flt).sort(order).skip(skip).limit(page_size).to_list(page_size)
    items = [await event_out(d, viewer_id) for d in docs]
    return {"items": items, "total": total, "page": page, "page_size": page_size}
