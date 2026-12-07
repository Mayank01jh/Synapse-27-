from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import Field

from app.core import crypto
from app.core.errors import bad_request, not_found
from app.core.security import current_user, require_admin
from app.core.utils import clamp_page, oid, regex_contains, to_api, utcnow
from app.db.mongo import get_db
from app.schemas.common import ApiModel, Ok
from app.services import contracts as contract_svc
from app.services import payments, profiles
from app.services.audit import audit
from app.services.notify import notify

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])
public_router = APIRouter(tags=["reports"])


class VerifyDecisionIn(ApiModel):
    action: Literal["approve", "reject"]
    reason: str | None = Field(default=None, max_length=500)
    lower_tds_checked: bool = False


class ActiveIn(ApiModel):
    active: bool


class PayoutIn(ApiModel):
    utr: str = Field(min_length=6, max_length=30, pattern=r"^[A-Za-z0-9]+$")


class RefundIn(ApiModel):
    amount_paise: int | None = Field(default=None, ge=1)
    note: str = Field(min_length=3, max_length=300)


class DisputeResolveIn(ApiModel):
    action: Literal["release", "refund"]
    note: str = Field(min_length=3, max_length=500)


class ReportIn(ApiModel):
    kind: Literal["profile", "event", "message", "contract", "other"]
    target_id: str = Field(max_length=60)
    reason: str = Field(min_length=10, max_length=1000)


@router.get("/stats")
async def stats():
    db = get_db()
    return {
        "users": {
            "sponsors": await db.users.count_documents({"role": "sponsor"}),
            "organizers": await db.users.count_documents({"role": "organizer"}),
        },
        "pending_verifications": await db.profiles.count_documents({"verification.status": "pending"}),
        "published_events": await db.events.count_documents({"status": "published"}),
        "contracts": {s: await db.contracts.count_documents({"status": s}) for s in ("pending_review", "ready_to_sign", "partially_signed", "executed", "completed")},
        "open_disputes": await db.contracts.count_documents({"escrow.dispute.status": "open"}),
        "payouts_pending": await db.payments.count_documents({"payout.status": "pending"}),
        "open_reports": await db.reports.count_documents({"status": "open"}),
    }


@router.get("/verifications")
async def verifications(status: Literal["pending", "verified", "rejected", "unverified"] = "pending", page: int = 1):
    page, size, skip = clamp_page(page, 20, 50)
    flt = {"verification.status": status}
    total = await get_db().profiles.count_documents(flt)
    docs = await get_db().profiles.find(flt).sort([("verification.submitted_at", 1)]).skip(skip).limit(size).to_list(size)
    items = []
    for p in docs:
        out = profiles.profile_out(p, p["user_id"], p["kind"])
        out["pan"] = crypto.decrypt(p.get("pan_enc"))
        user = await get_db().users.find_one({"_id": oid(p["user_id"])})
        out["user_email"] = user["email"] if user else ""
        out["user_phone"] = (user or {}).get("phone")
        items.append(out)
    return {"items": items, "total": total, "page": page, "page_size": size}


@router.post("/verifications/{user_id}", response_model=Ok)
async def decide_verification(user_id: str, body: VerifyDecisionIn, admin: dict = Depends(current_user)):
    p = await profiles.get_profile(user_id)
    if not p or p["verification"]["status"] != "pending":
        raise bad_request("There is nothing to review for this member")
    if body.action == "approve":
        checks = p["verification"].get("checks", {})
        if not checks.get("pan_format") or checks.get("gstin_valid") is False:
            raise bad_request("The PAN or GSTIN failed format checks. Reject and ask the member to correct them")
        new = {"status": "verified", "reviewed_at": utcnow(), "reviewed_by": admin["id"], "reason": None}
    else:
        if not body.reason:
            raise bad_request("Tell the member why, so they can fix it")
        new = {"status": "rejected", "reviewed_at": utcnow(), "reviewed_by": admin["id"], "reason": body.reason}
    await get_db().profiles.update_one({"user_id": user_id}, {"$set": {f"verification.{k}": v for k, v in new.items()}})
    await audit(admin["id"], f"verification.{body.action}", "profile", user_id, reason=body.reason)
    title = "Your organisation is verified" if body.action == "approve" else "Verification needs changes"
    await notify(user_id, "verification_result", title, body.reason or "You can now sign contracts and receive payments.", "/profile", email=True)
    return Ok(message="Saved")


@router.get("/users")
async def users(q: str | None = None, role: str | None = None, page: int = Query(default=1, ge=1)):
    page, size, skip = clamp_page(page, 25, 50)
    flt: dict = {}
    if role:
        flt["role"] = role
    if q:
        rx = regex_contains(q)
        flt["$or"] = [{"email": rx}, {"full_name": rx}]
    total = await get_db().users.count_documents(flt)
    docs = await get_db().users.find(flt, {"password_hash": 0}).sort([("created_at", -1)]).skip(skip).limit(size).to_list(size)
    return {"items": to_api(docs), "total": total, "page": page, "page_size": size}


@router.post("/users/{user_id}/active", response_model=Ok)
async def set_active(user_id: str, body: ActiveIn, admin: dict = Depends(current_user)):
    if user_id == admin["id"]:
        raise bad_request("You cannot deactivate yourself")
    res = await get_db().users.update_one({"_id": oid(user_id, "User")}, {"$set": {"is_active": body.active}})
    if not res.matched_count:
        raise not_found("User not found")
    if not body.active:
        await get_db().sessions.delete_many({"user_id": user_id})
    await audit(admin["id"], "user.active", "user", user_id, active=body.active)
    return Ok()


@router.get("/contracts")
async def contracts(status: str | None = None, page: int = Query(default=1, ge=1)):
    page, size, skip = clamp_page(page, 25, 50)
    flt = {"status": status} if status else {}
    total = await get_db().contracts.count_documents(flt)
    docs = await get_db().contracts.find(flt).sort([("updated_at", -1)]).skip(skip).limit(size).to_list(size)
    items = [
        {
            "id": str(c["_id"]),
            "number": c["number"],
            "status": c["status"],
            "event_title": c["terms"]["event_title"],
            "amount_paise": c["terms"]["amount_paise"],
            "sponsor": c["parties"]["sponsor"]["name"],
            "organizer": c["parties"]["organizer"]["name"],
            "dispute": (c.get("escrow") or {}).get("dispute"),
            "updated_at": c["updated_at"],
        }
        for c in docs
    ]
    return {"items": to_api(items), "total": total, "page": page, "page_size": size}


@router.get("/payments")
async def payments_list(settlement: str | None = None, status: str | None = None, page: int = Query(default=1, ge=1)):
    page, size, skip = clamp_page(page, 25, 50)
    flt: dict = {"status": {"$nin": ["abandoned"]}}
    if settlement:
        flt["settlement"] = settlement
    if status:
        flt["status"] = status
    total = await get_db().payments.count_documents(flt)
    docs = await get_db().payments.find(flt).sort([("created_at", -1)]).skip(skip).limit(size).to_list(size)
    items = []
    for p in docs:
        row = await payments.payment_out(p)
        org = await profiles.get_profile(p["organizer_id"])
        row["organizer_name"] = (org or {}).get("display_name")
        bank = (org or {}).get("bank")
        if bank:
            row["organizer_bank"] = {
                "account_name": bank["account_name"],
                "account_number": crypto.decrypt(bank["account_number_enc"]),
                "ifsc": bank["ifsc"],
                "bank_name": bank["bank_name"],
            }
        items.append(row)
    return {"items": items, "total": total, "page": page, "page_size": size}


@router.post("/payments/{payment_id}/payout")
async def payout(payment_id: str, body: PayoutIn, admin: dict = Depends(current_user)):
    return await payments.payment_out(await payments.admin_payout(admin, payment_id, body.utr.upper()))


@router.post("/payments/{payment_id}/refund")
async def refund(payment_id: str, body: RefundIn, admin: dict = Depends(current_user)):
    return await payments.payment_out(await payments.admin_refund(admin, payment_id, body.amount_paise, body.note))


@router.post("/contracts/{contract_id}/dispute")
async def resolve_dispute(contract_id: str, body: DisputeResolveIn, admin: dict = Depends(current_user)):
    c = await payments.admin_resolve_dispute(admin, contract_id, body.action, body.note)
    return await contract_svc.contract_out(c, admin["id"])


@router.get("/events")
async def events(status: str | None = None, page: int = Query(default=1, ge=1)):
    page, size, skip = clamp_page(page, 25, 50)
    flt = {"status": status} if status else {}
    docs = await get_db().events.find(flt).sort([("created_at", -1)]).skip(skip).limit(size).to_list(size)
    return {"items": to_api(docs), "total": await get_db().events.count_documents(flt), "page": page, "page_size": size}


@router.post("/events/{event_id}/suspend", response_model=Ok)
async def suspend_event(event_id: str, admin: dict = Depends(current_user)):
    res = await get_db().events.update_one({"_id": oid(event_id, "Event"), "status": "published"}, {"$set": {"status": "suspended", "updated_at": utcnow()}})
    if not res.modified_count:
        raise bad_request("Only published events can be suspended")
    await audit(admin["id"], "event.suspend", "event", event_id)
    return Ok()


@router.get("/reports")
async def reports(status: Literal["open", "resolved"] = "open"):
    docs = await get_db().reports.find({"status": status}).sort([("created_at", -1)]).to_list(100)
    return to_api(docs)


@router.post("/reports/{report_id}/resolve", response_model=Ok)
async def resolve_report(report_id: str, admin: dict = Depends(current_user)):
    await get_db().reports.update_one({"_id": oid(report_id, "Report")}, {"$set": {"status": "resolved", "resolved_by": admin["id"], "resolved_at": utcnow()}})
    return Ok()


@router.get("/audit")
async def audit_log(entity: str | None = None, entity_id: str | None = None):
    flt: dict = {}
    if entity:
        flt["entity"] = entity
    if entity_id:
        flt["entity_id"] = entity_id
    docs = await get_db().audit_logs.find(flt).sort([("at", -1)]).to_list(200)
    return to_api(docs)


@public_router.post("/reports", response_model=Ok, status_code=201)
async def create_report(body: ReportIn, user: dict = Depends(current_user)):
    """IT Rules 2021: a way for users to flag content. Admins see these in the queue."""
    await get_db().reports.insert_one({**body.model_dump(), "reporter_id": user["id"], "status": "open", "created_at": utcnow()})
    async for admin in get_db().users.find({"role": "admin", "is_active": True}):
        await notify(admin["_id"], "report", "New report to review", body.reason[:140], "/admin")
    return Ok(message="Thanks. Our team will review this")
