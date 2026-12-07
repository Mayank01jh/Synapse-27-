from fastapi import APIRouter, Depends
from pydantic import Field

from app.core.config import settings
from app.core.ratelimit import rate_limit
from app.core.security import current_user
from app.db.mongo import get_db
from app.models import constants as k
from app.schemas.common import ApiModel
from app.services.tax import Party, compute_tax

router = APIRouter(tags=["meta"])


@router.get("/meta")
async def meta():
    return {
        "app_name": settings.app_name,
        "entity_types": k.ENTITY_TYPES,
        "organizer_kinds": k.ORGANIZER_KINDS,
        "event_categories": k.EVENT_CATEGORIES,
        "sponsor_sectors": k.SPONSOR_SECTORS,
        "states": k.STATES,
        "cancellation_policies": k.CANCELLATION_POLICIES,
        "stamp_borne_by": k.STAMP_BORNE_BY,
        "payment_provider": settings.payment_provider,
        "platform_fee_percent": str(settings.platform_fee_percent),
        "auto_release_days": settings.auto_release_days,
        "gst_rate_percent": str(settings.gst_rate_percent),
        "terms_version": "2026-10",
        "grievance_officer": {"name": settings.grievance_officer_name, "email": settings.grievance_officer_email},
        "company_legal_name": settings.company_legal_name,
    }


class TaxCalcIn(ApiModel):
    amount_paise: int = Field(ge=100_000, le=100_000_000_000)
    sponsor_entity_type: str
    sponsor_state: str
    sponsor_tax_audit: bool = False
    organizer_entity_type: str
    organizer_state: str
    organizer_gst_registered: bool = False


@router.post("/public/tax-calculator", dependencies=[Depends(rate_limit("taxcalc", 60, 60))])
async def tax_calculator(body: TaxCalcIn):
    """Free tool on the landing page: shows who pays what tax on a sponsorship."""
    from app.core.errors import bad_request

    for et in (body.sponsor_entity_type, body.organizer_entity_type):
        if et not in k.ENTITY_TYPES:
            raise bad_request("Choose a valid entity type")
    for st in (body.sponsor_state, body.organizer_state):
        if st not in k.STATES:
            raise bad_request("Choose a valid state")
    sponsor = Party(body.sponsor_entity_type, body.sponsor_state, tax_audit_applicable=body.sponsor_tax_audit)
    organizer = Party(body.organizer_entity_type, body.organizer_state, gstin="registered" if body.organizer_gst_registered else "")
    return compute_tax(body.amount_paise, sponsor, organizer).to_dict()


@router.get("/me/overview")
async def overview(user: dict = Depends(current_user)):
    db = get_db()
    uid = user["id"]
    mine = {"$or": [{"sponsor_id": uid}, {"organizer_id": uid}]}
    return {
        "pending_requests": await db.connections.count_documents({"recipient_id": uid, "status": "pending"}),
        "connections": await db.connections.count_documents({"$or": [{"requester_id": uid}, {"recipient_id": uid}], "status": "accepted"}),
        "unread_messages": await db.messages.count_documents({"sender_id": {"$ne": uid}, "read_at": None, "connection_id": {"$in": await _conn_ids(uid)}}),
        "contracts_awaiting_me": await _awaiting(uid),
        "contracts_active": await db.contracts.count_documents({**mine, "status": "executed"}),
        "upcoming_meetings": await db.meetings.count_documents({"participants": uid, "status": {"$in": ["proposed", "confirmed"]}}),
    }


async def _conn_ids(uid: str) -> list[str]:
    docs = get_db().connections.find({"$or": [{"requester_id": uid}, {"recipient_id": uid}], "status": "accepted"}, {"_id": 1})
    return [str(d["_id"]) async for d in docs]


async def _awaiting(uid: str) -> int:
    n = 0
    async for c in get_db().contracts.find({"$or": [{"sponsor_id": uid}, {"organizer_id": uid}], "status": {"$in": ["pending_review", "ready_to_sign", "partially_signed"]}}):
        role = "sponsor" if c["sponsor_id"] == uid else "organizer"
        if (c["status"] == "pending_review" and uid not in c.get("agreed_by", [])) or (c["status"] != "pending_review" and not c["signatures"].get(role)):
            n += 1
    return n
