import hashlib
import json
import secrets
from datetime import date, timedelta
from pathlib import Path

from app.core import crypto
from app.core.config import settings
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.utils import fy_of, oid, to_api, utcnow
from app.db.mongo import get_db
from app.models.constants import STATES
from app.schemas.contract import TermsIn
from app.services import connections as conns
from app.services import contract_pdf, otp, profiles
from app.services.audit import audit, next_sequence
from app.services.mailer import send_email
from app.services.notify import notify
from app.services.tax import compute_tax, split_installments

OPEN_STATUSES = ("pending_review", "ready_to_sign", "partially_signed")
LIVE_STATUSES = (*OPEN_STATUSES, "executed")
SLOT_STATUSES = ("partially_signed", "executed", "completed")


async def get_contract(contract_id: str, user: dict, allow_admin: bool = False) -> dict:
    c = await get_db().contracts.find_one({"_id": oid(contract_id, "Contract")})
    if not c:
        raise not_found("Contract not found")
    if user["id"] not in (c["sponsor_id"], c["organizer_id"]) and not (allow_admin and user["role"] == "admin"):
        raise not_found("Contract not found")
    return c


def role_in(c: dict, user_id: str) -> str:
    return "sponsor" if c["sponsor_id"] == user_id else "organizer"


def canonical_hash(c: dict) -> str:
    payload = {"terms": c["terms"], "parties": c["parties"], "number": c["number"], "revision": c["revision"]}
    blob = json.dumps(payload, sort_keys=True, default=str, separators=(",", ":")).encode()
    return hashlib.sha256(blob).hexdigest()


async def _party_snapshot(user_id: str) -> dict:
    profile = await profiles.get_profile(user_id)
    user = await get_db().users.find_one({"_id": oid(user_id, "User")})
    if not profile or not user:
        raise bad_request("A party's profile is incomplete")
    return profiles.party_snapshot(profile, user)


async def _slots_left(event: dict, tier_id: str, exclude_contract: str | None = None) -> int:
    flt: dict = {"event_id": str(event["_id"]), "tier_id": tier_id, "status": {"$in": list(SLOT_STATUSES)}}
    if exclude_contract:
        flt["_id"] = {"$ne": oid(exclude_contract)}
    taken = await get_db().contracts.count_documents(flt)
    tier = next((t for t in event.get("tiers", []) if t["id"] == tier_id), None)
    return (tier["slots"] if tier else 0) - taken


async def _build_terms(data: TermsIn, organizer_id: str, exclude_contract: str | None = None) -> dict:
    event = None
    title = data.event_title
    start, end, venue = data.event_start, data.event_end, data.venue
    if data.event_id:
        event = await get_db().events.find_one({"_id": oid(data.event_id, "Event")})
        if not event or event["organizer_id"] != organizer_id or event["status"] not in ("published", "closed"):
            raise bad_request("That event is not available for this organiser")
        title = event["title"]
        start, end, venue = date.fromisoformat(event["start_date"]), date.fromisoformat(event["end_date"]), f"{event['venue']}, {event['city']}"
        if event["end_date"] < date.today().isoformat():
            raise bad_request("This event has already ended")
    if data.tier_id:
        if not event:
            raise bad_request("A package can only be chosen for a listed event")
        if not any(t["id"] == data.tier_id for t in event.get("tiers", [])):
            raise bad_request("That sponsorship package does not exist")
        if await _slots_left(event, data.tier_id, exclude_contract) <= 0:
            raise conflict("All slots of this package are taken", "tier_full")
    for inst in data.installments:
        if inst.due_type == "date" and inst.due_date and inst.due_date < date.today():
            raise bad_request("An installment due date is in the past")
        if inst.due_type == "date" and end and inst.due_date and inst.due_date > end + timedelta(days=60):
            raise bad_request("An installment is due long after the event. Choose an earlier date")
    return {
        "title": data.title or f"Sponsorship Agreement: {title}",
        "event_title": title,
        "event_start": start.isoformat() if start else None,
        "event_end": end.isoformat() if end else None,
        "venue": venue,
        "amount_paise": data.amount_paise,
        "sponsor_benefits": data.sponsor_benefits,
        "organizer_deliverables": data.organizer_deliverables,
        "installments": [
            {
                "id": secrets.token_hex(3),
                "label": i.label,
                "percent": i.percent,
                "due_type": i.due_type,
                "due_date": i.due_date.isoformat() if i.due_date else None,
            }
            for i in data.installments
        ],
        "cancellation_policy": data.cancellation_policy,
        "stamp_borne_by": data.stamp_borne_by,
        "jurisdiction_city": data.jurisdiction_city,
        "special_terms": data.special_terms,
    }


def _tax_for(terms: dict, parties: dict) -> dict:
    result = compute_tax(
        terms["amount_paise"],
        profiles.tax_party_from_snapshot(parties["sponsor"]),
        profiles.tax_party_from_snapshot(parties["organizer"]),
    )
    return result.to_dict()


async def _require_both_verified(sponsor_id: str, organizer_id: str) -> None:
    for uid, who in ((sponsor_id, "The sponsor"), (organizer_id, "The organiser")):
        p = await profiles.get_profile(uid)
        if not profiles.is_complete(p):
            raise forbidden(f"{who}'s profile is incomplete", "profile_incomplete")
        if not profiles.is_verified(p):
            raise forbidden(f"{who} has not been verified yet. Contracts need both sides verified", "not_verified")


async def create(user: dict, connection_id: str, data: TermsIn) -> dict:
    conn = await conns.get_accepted(connection_id, user["id"])
    requester_is_sponsor = await _is_role(conn["requester_id"], "sponsor")
    sponsor_id = conn["requester_id"] if requester_is_sponsor else conn["recipient_id"]
    organizer_id = conns.other_id(conn, sponsor_id)
    if user["id"] not in (sponsor_id, organizer_id):
        raise forbidden()
    await _require_both_verified(sponsor_id, organizer_id)
    terms = await _build_terms(data, organizer_id)
    parties = {"sponsor": await _party_snapshot(sponsor_id), "organizer": await _party_snapshot(organizer_id)}
    seq = await next_sequence(f"contract:{utcnow().year}")
    now = utcnow()
    doc = {
        "number": f"SS-{now.year}-{seq:06d}",
        "connection_id": connection_id,
        "event_id": data.event_id,
        "tier_id": data.tier_id,
        "sponsor_id": sponsor_id,
        "organizer_id": organizer_id,
        "created_by": user["id"],
        "status": "pending_review",
        "revision": 1,
        "terms": terms,
        "parties": parties,
        "agreed_by": [user["id"]],
        "content_hash": None,
        "signatures": {"sponsor": None, "organizer": None},
        "installments": [],
        "stamp": None,
        "escrow": {},
        "cancellation": None,
        "history": [{"at": now, "by": user["id"], "action": "created", "note": "Proposed terms"}],
        "created_at": now,
        "updated_at": now,
    }
    doc["tax"] = _tax_for(terms, parties)
    res = await get_db().contracts.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user["id"], "contract.create", "contract", str(res.inserted_id), number=doc["number"])
    await notify(
        conns.other_id(conn, user["id"]),
        "contract_proposed",
        f"Sponsorship terms proposed: {terms['event_title']}",
        "Review and respond",
        f"/contracts/{res.inserted_id}",
        email=True,
    )
    return doc


async def _is_role(user_id: str, role: str) -> bool:
    u = await get_db().users.find_one({"_id": oid(user_id, "User")})
    return bool(u and u["role"] == role)


async def revise(user: dict, contract_id: str, data: TermsIn) -> dict:
    c = await get_contract(contract_id, user)
    if c["status"] not in ("pending_review", "ready_to_sign"):
        raise bad_request("These terms can no longer be changed" if c["status"] != "partially_signed" else "A party has already signed, so the terms are locked", "terms_locked")
    await _require_both_verified(c["sponsor_id"], c["organizer_id"])
    terms = await _build_terms(data, c["organizer_id"], contract_id)
    parties = {"sponsor": await _party_snapshot(c["sponsor_id"]), "organizer": await _party_snapshot(c["organizer_id"])}
    now = utcnow()
    update = {
        "terms": terms,
        "parties": parties,
        "tax": _tax_for(terms, parties),
        "event_id": data.event_id,
        "tier_id": data.tier_id,
        "revision": c["revision"] + 1,
        "agreed_by": [user["id"]],
        "content_hash": None,
        "status": "pending_review",
        "updated_at": now,
    }
    res = await get_db().contracts.update_one(
        {"_id": c["_id"], "status": {"$in": ["pending_review", "ready_to_sign"]}, "revision": c["revision"]},
        {"$set": update, "$push": {"history": {"at": now, "by": user["id"], "action": "revised", "note": f"Revision {c['revision'] + 1}"}}},
    )
    if res.modified_count == 0:
        raise conflict("The other party changed this contract at the same time. Reload and try again")
    other = c["organizer_id"] if user["id"] == c["sponsor_id"] else c["sponsor_id"]
    await notify(other, "contract_revised", "Sponsorship terms were updated", terms["event_title"], f"/contracts/{c['_id']}", email=True)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def agree(user: dict, contract_id: str) -> dict:
    c = await get_contract(contract_id, user)
    if c["status"] != "pending_review":
        raise bad_request("There are no terms waiting for agreement")
    if user["id"] in c["agreed_by"]:
        raise bad_request("You proposed or already accepted the current terms. Waiting for the other party")
    await _require_both_verified(c["sponsor_id"], c["organizer_id"])
    c["agreed_by"] = [*c["agreed_by"], user["id"]]
    c["status"] = "ready_to_sign"
    h = canonical_hash(c)
    now = utcnow()
    await get_db().contracts.update_one(
        {"_id": c["_id"], "status": "pending_review", "revision": c["revision"]},
        {
            "$set": {"agreed_by": c["agreed_by"], "status": "ready_to_sign", "content_hash": h, "updated_at": now},
            "$push": {"history": {"at": now, "by": user["id"], "action": "agreed", "note": "Both parties agreed the terms"}},
        },
    )
    other = c["organizer_id"] if user["id"] == c["sponsor_id"] else c["sponsor_id"]
    await notify(other, "contract_agreed", "Terms agreed. Ready to sign", c["terms"]["event_title"], f"/contracts/{c['_id']}", email=True)
    await audit(user["id"], "contract.agree", "contract", str(c["_id"]), content_hash=h)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def decline(user: dict, contract_id: str, reason: str) -> dict:
    c = await get_contract(contract_id, user)
    if c["status"] not in ("pending_review", "ready_to_sign"):
        raise bad_request("This contract cannot be declined now. Use cancel instead")
    now = utcnow()
    await get_db().contracts.update_one(
        {"_id": c["_id"]},
        {
            "$set": {"status": "declined", "updated_at": now},
            "$push": {"history": {"at": now, "by": user["id"], "action": "declined", "note": reason}},
        },
    )
    other = c["organizer_id"] if user["id"] == c["sponsor_id"] else c["sponsor_id"]
    await notify(other, "contract_declined", "Sponsorship terms were declined", reason[:140], f"/contracts/{c['_id']}", email=True)
    return await get_db().contracts.find_one({"_id": c["_id"]})


def _otp_ref(c: dict) -> str:
    return f"{c['_id']}:{(c.get('content_hash') or '')[:16]}"


async def request_sign_otp(user: dict, contract_id: str) -> str:
    c = await get_contract(contract_id, user)
    if c["status"] not in ("ready_to_sign", "partially_signed"):
        raise bad_request("This contract is not open for signing")
    role = role_in(c, user["id"])
    if c["signatures"].get(role):
        raise bad_request("You have already signed this contract")
    await _require_both_verified(c["sponsor_id"], c["organizer_id"])
    code = await otp.issue(user["id"], "contract_sign", _otp_ref(c))
    await send_email(
        user["email"],
        f"{settings.app_name}: code to sign {c['number']}",
        f"Your code to sign contract {c['number']} ({c['terms']['event_title']}) is {code}.\n"
        "It expires in 10 minutes. Share it with nobody. If you did not start this, ignore this email and change your password.",
    )
    return user["email"]


async def sign(user: dict, contract_id: str, code: str, typed_name: str, ip: str | None, user_agent: str) -> dict:
    c = await get_contract(contract_id, user)
    if c["status"] not in ("ready_to_sign", "partially_signed"):
        raise bad_request("This contract is not open for signing")
    role = role_in(c, user["id"])
    party = c["parties"][role]
    if c["signatures"].get(role):
        raise bad_request("You have already signed this contract")
    if " ".join(typed_name.lower().split()) != " ".join(party["signatory_name"].lower().split()):
        raise bad_request(
            f"Type the authorised signatory's name exactly as in your profile: {party['signatory_name']}", "signatory_mismatch"
        )
    await _require_both_verified(c["sponsor_id"], c["organizer_id"])
    if canonical_hash({**c, "revision": c["revision"]}) != c["content_hash"]:
        raise conflict("The contract content changed after it was agreed. Ask for a fresh review", "hash_mismatch")
    if c.get("tier_id") and c.get("event_id"):
        event = await get_db().events.find_one({"_id": oid(c["event_id"], "Event")})
        if not event or await _slots_left(event, c["tier_id"], str(c["_id"])) <= 0:
            raise conflict("This package has just sold out", "tier_full")
    await otp.verify(user["id"], "contract_sign", code, _otp_ref(c))

    now = utcnow()
    signature = {
        "user_id": user["id"],
        "signatory_name": party["signatory_name"],
        "designation": party["signatory_designation"],
        "signed_at": now,
        "ip": ip,
        "user_agent": (user_agent or "")[:200],
        "method": "email_otp",
        "otp_sent_to": user["email"],
        "content_hash": c["content_hash"],
    }
    res = await get_db().contracts.update_one(
        {
            "_id": c["_id"],
            f"signatures.{role}": None,
            "status": {"$in": ["ready_to_sign", "partially_signed"]},
            "revision": c["revision"],
            "content_hash": c["content_hash"],
        },
        {
            "$set": {f"signatures.{role}": signature, "status": "partially_signed", "updated_at": now},
            "$push": {"history": {"at": now, "by": user["id"], "action": "signed", "note": f"Signed by {party['signatory_name']}"}},
        },
    )
    if res.modified_count == 0:
        raise conflict("This contract was just updated. Reload the page")
    await audit(user["id"], "contract.sign", "contract", str(c["_id"]), role=role, ip=ip, content_hash=c["content_hash"])
    c = await get_db().contracts.find_one({"_id": c["_id"]})
    other = c["organizer_id"] if role == "sponsor" else c["sponsor_id"]
    if c["signatures"]["sponsor"] and c["signatures"]["organizer"]:
        c = await _execute(c)
    else:
        await notify(other, "contract_signed_one", f"{party['name']} signed. Your signature is needed", c["terms"]["event_title"], f"/contracts/{c['_id']}", email=True)
    return c


async def _execute(c: dict) -> dict:
    # Claim the transition so two simultaneous final signatures cannot both build the PDF and reset installments.
    claimed = await get_db().contracts.find_one_and_update({"_id": c["_id"], "status": "partially_signed"}, {"$set": {"status": "executing"}})
    if not claimed:
        return await get_db().contracts.find_one({"_id": c["_id"]})
    try:
        return await _execute_claimed(c)
    except Exception:
        await get_db().contracts.update_one({"_id": c["_id"], "status": "executing"}, {"$set": {"status": "partially_signed"}})
        raise


async def _execute_claimed(c: dict) -> dict:
    terms = c["terms"]
    amounts = split_installments(terms["amount_paise"], [i["percent"] for i in terms["installments"]])
    today = date.today().isoformat()
    installments = []
    for inst, amt in zip(terms["installments"], amounts, strict=True):
        installments.append(
            {
                "id": inst["id"],
                "label": inst["label"],
                "percent": inst["percent"],
                "base_amount_paise": amt,
                "due_date": today if inst["due_type"] == "on_signing" else inst["due_date"],
                "status": "scheduled",
                "invoice_id": None,
                "payment_id": None,
            }
        )
    now = utcnow()
    c["status"] = "executed"
    c["executed_at"] = now
    c["installments"] = installments
    pdf = contract_pdf.contract_pdf(c, executed=True)
    pdf_sha = hashlib.sha256(pdf).hexdigest()
    stored = f"{secrets.token_hex(16)}.pdf"
    root = Path(settings.upload_dir)
    root.mkdir(parents=True, exist_ok=True)
    (root / stored).write_bytes(pdf)
    up = await get_db().uploads.insert_one(
        {
            "owner_id": c["organizer_id"],
            "kind": "contract_pdf",
            "contract_id": str(c["_id"]),
            "filename": f"{c['number']}-executed.pdf",
            "content_type": "application/pdf",
            "size": len(pdf),
            "stored_name": stored,
            "created_at": now,
        }
    )
    await get_db().contracts.update_one(
        {"_id": c["_id"]},
        {
            "$set": {
                "status": "executed",
                "executed_at": now,
                "installments": installments,
                "pdf_upload_id": str(up.inserted_id),
                "pdf_sha256": pdf_sha,
                "updated_at": now,
            },
            "$push": {"history": {"at": now, "by": None, "action": "executed", "note": "Both parties signed"}},
        },
    )
    await audit(None, "contract.execute", "contract", str(c["_id"]), pdf_sha256=pdf_sha)
    for uid in (c["sponsor_id"], c["organizer_id"]):
        await notify(uid, "contract_executed", f"Contract {c['number']} is signed by both parties", terms["event_title"], f"/contracts/{c['_id']}", email=True)
    if c.get("event_id"):
        await _maybe_close_event(c)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def _maybe_close_event(c: dict) -> None:
    ev = await get_db().events.find_one({"_id": oid(c["event_id"], "Event")})
    if not ev or ev["status"] != "published":
        return
    full = True
    for t in ev.get("tiers", []):
        if await _slots_left(ev, t["id"]) > 0:
            full = False
            break
    if full:
        await get_db().events.update_one({"_id": ev["_id"]}, {"$set": {"status": "closed", "updated_at": utcnow()}})


async def record_stamp(user: dict, contract_id: str, certificate_no: str, state: str, amount_paise: int) -> dict:
    c = await get_contract(contract_id, user)
    if c["status"] not in ("executed", "completed", "partially_signed", "ready_to_sign"):
        raise bad_request("Record stamp duty once the contract is ready to sign or signed")
    stamp = {
        "certificate_no": certificate_no.strip(),
        "state": state.strip(),
        "amount_paise": amount_paise,
        "recorded_by": user["id"],
        "recorded_at": utcnow(),
    }
    await get_db().contracts.update_one({"_id": c["_id"]}, {"$set": {"stamp": stamp, "updated_at": utcnow()}})
    await audit(user["id"], "contract.stamp", "contract", contract_id, certificate_no=certificate_no)
    return await get_db().contracts.find_one({"_id": c["_id"]})


def suggested_refund_percent(c: dict, cancelled_by_role: str) -> int:
    if cancelled_by_role == "organizer":
        return 100
    policy = c["terms"]["cancellation_policy"]
    start = c["terms"].get("event_start")
    if not start:
        return 0
    days = (date.fromisoformat(start) - date.today()).days
    if policy == "standard":
        return 100 if days >= 30 else 50 if days >= 15 else 0
    if policy == "flexible":
        return 100 if days >= 15 else 0
    return 0


async def cancel(user: dict, contract_id: str, reason: str) -> dict:
    c = await get_contract(contract_id, user)
    role = role_in(c, user["id"])
    now = utcnow()
    other = c["organizer_id"] if role == "sponsor" else c["sponsor_id"]
    if c["status"] in OPEN_STATUSES:
        await get_db().contracts.update_one(
            {"_id": c["_id"]},
            {
                "$set": {"status": "cancelled", "updated_at": now},
                "$push": {"history": {"at": now, "by": user["id"], "action": "cancelled", "note": reason}},
            },
        )
        await notify(other, "contract_cancelled", "A sponsorship contract was cancelled", reason[:140], f"/contracts/{c['_id']}", email=True)
    elif c["status"] == "executed":
        if c.get("cancellation") and c["cancellation"].get("status") == "requested":
            raise bad_request("A cancellation request is already waiting for a reply")
        req = {
            "status": "requested",
            "requested_by": user["id"],
            "requested_by_role": role,
            "reason": reason,
            "requested_at": now,
            "suggested_refund_percent": suggested_refund_percent(c, role),
        }
        await get_db().contracts.update_one(
            {"_id": c["_id"]},
            {"$set": {"cancellation": req, "updated_at": now}, "$push": {"history": {"at": now, "by": user["id"], "action": "cancellation_requested", "note": reason}}},
        )
        await notify(other, "cancellation_requested", "Cancellation requested for a signed contract", reason[:140], f"/contracts/{c['_id']}", email=True)
    else:
        raise bad_request("This contract cannot be cancelled in its current state")
    await audit(user["id"], "contract.cancel", "contract", contract_id, reason=reason)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def answer_cancellation(user: dict, contract_id: str, accept: bool) -> dict:
    c = await get_contract(contract_id, user)
    req = c.get("cancellation")
    if c["status"] != "executed" or not req or req["status"] != "requested":
        raise bad_request("There is no cancellation request to answer")
    if req["requested_by"] == user["id"]:
        raise bad_request("The other party must answer your request")
    now = utcnow()
    if accept:
        paid = await get_db().payments.count_documents({"contract_id": str(c["_id"]), "status": {"$in": ["captured", "paid", "awaiting_confirmation"]}})
        req = {**req, "status": "accepted", "answered_at": now, "refund_review": bool(paid)}
        await get_db().contracts.update_one(
            {"_id": c["_id"]},
            {"$set": {"status": "cancelled", "cancellation": req, "updated_at": now}, "$push": {"history": {"at": now, "by": user["id"], "action": "cancelled", "note": "Cancellation accepted"}}},
        )
        if paid:
            async for admin in get_db().users.find({"role": "admin", "is_active": True}):
                await notify(admin["_id"], "refund_review", f"Refund review needed for {c['number']}", "", f"/admin/contracts/{c['_id']}")
    else:
        req = {**req, "status": "declined", "answered_at": now}
        await get_db().contracts.update_one(
            {"_id": c["_id"]},
            {"$set": {"cancellation": req, "updated_at": now}, "$push": {"history": {"at": now, "by": user["id"], "action": "cancellation_declined", "note": ""}}},
        )
    await notify(req["requested_by"], "cancellation_answered", "Your cancellation request was " + ("accepted" if accept else "declined"), "", f"/contracts/{c['_id']}", email=True)
    await audit(user["id"], "contract.cancel_answer", "contract", contract_id, accept=accept)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def contract_out(c: dict, user_id: str) -> dict:
    out = to_api({k: v for k, v in c.items() if k not in ("parties", "pdf_upload_id")})
    parties = {}
    for role, p in c["parties"].items():
        pan = crypto.decrypt(p.get("pan_enc"))
        parties[role] = {
            **{k: v for k, v in p.items() if k not in ("pan_enc", "email", "lower_tds_rate", "tax_audit_applicable")},
            "pan": pan,
            "state_name": STATES.get(p.get("state", ""), ""),
        }
    out["parties"] = parties
    role = role_in(c, user_id) if user_id in (c["sponsor_id"], c["organizer_id"]) else "admin"
    out["my_role"] = role
    out["agreed_by"] = c.get("agreed_by", [])
    out["awaiting_me"] = (
        (c["status"] == "pending_review" and user_id not in c.get("agreed_by", []))
        or (c["status"] in ("ready_to_sign", "partially_signed") and role in ("sponsor", "organizer") and not c["signatures"].get(role))
    )
    out["pdf_sha256"] = c.get("pdf_sha256")
    out["pdf_upload_id"] = c.get("pdf_upload_id")
    out["history"] = [to_api(h) for h in c.get("history", [])]
    out["reviewed_by_me"] = bool(await get_db().reviews.find_one({"contract_id": str(c["_id"]), "reviewer_id": user_id}))
    out["fy"] = fy_of(c["created_at"])
    return out
