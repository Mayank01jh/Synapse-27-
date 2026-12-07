from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.core.errors import not_found
from app.core.security import optional_user, require_roles, verified_email_user
from app.core.utils import oid
from app.db.mongo import get_db
from app.schemas.common import Ok, Page
from app.schemas.event import EventIn, EventOut
from app.services import events as svc

router = APIRouter(tags=["events"])

organizer_user = Depends(require_roles("organizer"))


class StatusIn(BaseModel):
    status: Literal["closed", "completed", "cancelled", "draft"]


@router.get("/events", response_model=Page[EventOut])
async def list_events(
    q: Annotated[str | None, Query(max_length=80)] = None,
    category: str | None = None,
    state: str | None = None,
    city: str | None = None,
    date_from: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    date_to: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    min_footfall: int | None = Query(default=None, ge=0),
    max_package_paise: int | None = Query(default=None, ge=0),
    include_past: bool = False,
    organizer_id: str | None = None,
    sort: Literal["soonest", "newest", "footfall"] = "soonest",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=48),
    user: dict | None = Depends(optional_user),
):
    return await svc.search_events(
        q=q,
        category=category,
        state=state,
        city=city,
        date_from=date_from,
        date_to=date_to,
        min_footfall=min_footfall,
        max_package_paise=max_package_paise,
        include_past=include_past,
        organizer_id=organizer_id,
        sort=sort,
        page=page,
        page_size=page_size,
        viewer_id=user["id"] if user else None,
    )


@router.get("/events/{event_id}", response_model=EventOut)
async def get_event(event_id: str, user: dict | None = Depends(optional_user)):
    ev = await get_db().events.find_one({"_id": oid(event_id, "Event")})
    if not ev:
        raise not_found("Event not found")
    is_owner = bool(user and user["id"] == ev["organizer_id"])
    is_admin = bool(user and user["role"] == "admin")
    if ev["status"] not in svc.PUBLIC_STATUSES and not (is_owner or is_admin):
        raise not_found("Event not found")
    if not is_owner:
        await get_db().events.update_one({"_id": ev["_id"]}, {"$inc": {"views": 1}})
    return await svc.event_out(ev, user["id"] if user else None)


@router.post("/events", response_model=EventOut, status_code=201)
async def create_event(body: EventIn, user: dict = Depends(verified_email_user)):
    if user["role"] != "organizer":
        from app.core.errors import forbidden

        raise forbidden("Only organisers can list events")
    ev = await svc.create_event(user, body)
    return await svc.event_out(ev, user["id"])


@router.put("/events/{event_id}", response_model=EventOut)
async def update_event(event_id: str, body: EventIn, user: dict = organizer_user):
    ev = await svc.update_event(user, event_id, body)
    return await svc.event_out(ev, user["id"])


@router.post("/events/{event_id}/publish", response_model=EventOut)
async def publish_event(event_id: str, user: dict = organizer_user):
    ev = await svc.publish_event(user, event_id)
    return await svc.event_out(ev, user["id"])


@router.post("/events/{event_id}/status", response_model=EventOut)
async def change_status(event_id: str, body: StatusIn, user: dict = organizer_user):
    ev = await svc.set_status(user, event_id, body.status)
    return await svc.event_out(ev, user["id"])


@router.delete("/events/{event_id}", response_model=Ok)
async def delete_event(event_id: str, user: dict = organizer_user):
    await svc.delete_draft(user, event_id)
    return Ok(message="Draft deleted")


@router.get("/me/events", response_model=list[EventOut])
async def my_events(user: dict = organizer_user):
    docs = await get_db().events.find({"organizer_id": user["id"]}).sort([("created_at", -1)]).to_list(200)
    return [await svc.event_out(d, user["id"]) for d in docs]


@router.post("/events/{event_id}/save", response_model=Ok)
async def save_event(event_id: str, user: dict = Depends(require_roles("sponsor"))):
    ev = await get_db().events.find_one({"_id": oid(event_id, "Event"), "status": "published"})
    if not ev:
        raise not_found("Event not found")
    await get_db().saved_events.update_one(
        {"user_id": user["id"], "event_id": event_id}, {"$setOnInsert": {"created_at": ev["created_at"]}}, upsert=True
    )
    return Ok()


@router.delete("/events/{event_id}/save", response_model=Ok)
async def unsave_event(event_id: str, user: dict = Depends(require_roles("sponsor"))):
    await get_db().saved_events.delete_one({"user_id": user["id"], "event_id": event_id})
    return Ok()


@router.get("/me/saved-events", response_model=list[EventOut])
async def saved_events(user: dict = Depends(require_roles("sponsor"))):
    ids = [s["event_id"] async for s in get_db().saved_events.find({"user_id": user["id"]})]
    docs = await get_db().events.find({"_id": {"$in": [oid(i) for i in ids]}, "status": {"$in": svc.PUBLIC_STATUSES}}).to_list(200)
    return [await svc.event_out(d, user["id"]) for d in docs]
