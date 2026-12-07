"""Invoices, payments, held-money release, refunds and TDS record keeping.

Money states for one installment:
  scheduled -> invoiced -> awaiting_confirmation (bank transfer, waiting for the organiser)
                        -> held (paid through the platform, held until delivery is confirmed)
  held -> released -> settled (platform paid the organiser, UTR recorded)
  offline bank transfers go straight to settled once the organiser confirms receipt.
  Any paid state can end in refunded.
"""

import hashlib
import hmac
import logging
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

import httpx

from app.core import crypto
from app.core.config import settings
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.utils import fy_bounds, fy_of, oid, to_api, utcnow
from app.db.mongo import get_db
from app.services import contracts as contract_svc
from app.services import profiles
from app.services.audit import audit, next_sequence
from app.services.notify import notify
from app.services.tax import compute_tax

log = logging.getLogger("sponsorsetu.pay")

PAID_STATES = ("captured", "paid")
PAYABLE_STATES = ("created", "awaiting_confirmation", "failed")


def _fee(base: int) -> tuple[int, int]:
    pct = settings.platform_fee_percent
    if pct <= 0:
        return 0, 0
    fee = int((Decimal(base) * pct / 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    fee_gst = int((Decimal(fee) * settings.platform_fee_gst_percent / 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return fee, fee_gst


def _installment(c: dict, installment_id: str) -> tuple[int, dict]:
    for i, inst in enumerate(c["installments"]):
        if inst["id"] == installment_id:
            return i, inst
    raise not_found("Installment not found")


async def _set_installment(contract_id, installment_id: str, **fields) -> None:
    sets = {f"installments.$.{k}": v for k, v in fields.items()}
    await get_db().contracts.update_one(
        {"_id": contract_id, "installments.id": installment_id}, {"$set": {**sets, "updated_at": utcnow()}}
    )


async def _fy_paid_before(sponsor_id: str, organizer_id: str, fy: str) -> int:
    start, end = fy_bounds(fy)
    total = 0
    async for inv in get_db().invoices.find(
        {"sponsor_id": sponsor_id, "organizer_id": organizer_id, "status": "paid", "issued_at": {"$gte": start, "$lt": end}}
    ):
        total += inv["taxable_value"]
    return total


async def _ensure_invoice(c: dict, inst: dict) -> dict:
    db = get_db()
    if inst.get("invoice_id"):
        inv = await db.invoices.find_one({"_id": oid(inst["invoice_id"], "Invoice")})
        if inv:
            return inv
    now = utcnow()
    fy = fy_of(now)
    before = await _fy_paid_before(c["sponsor_id"], c["organizer_id"], fy)
    result = compute_tax(
        inst["base_amount_paise"],
        profiles.tax_party_from_snapshot(c["parties"]["sponsor"]),
        profiles.tax_party_from_snapshot(c["parties"]["organizer"]),
        fy_paid_before=before,
    ).to_dict()
    seq = await next_sequence(f"invoice:{c['organizer_id']}:{fy}")
    doc = {
        "number": f"INV/{fy[2:]}/{seq:05d}",
        "fy": fy,
        "contract_id": str(c["_id"]),
        "contract_number": c["number"],
        "installment_id": inst["id"],
        "organizer_id": c["organizer_id"],
        "sponsor_id": c["sponsor_id"],
        "supplier": c["parties"]["organizer"],
        "recipient": c["parties"]["sponsor"],
        "description": f"Sponsorship of {c['terms']['event_title']}: {inst['label']} ({inst['percent']}% of agreed fee)",
        "taxable_value": inst["base_amount_paise"],
        "tax": result,
        "issued_at": now,
        "due_date": inst["due_date"],
        "status": "issued",
    }
    res = await db.invoices.insert_one(doc)
    doc["_id"] = res.inserted_id
    await _set_installment(c["_id"], inst["id"], invoice_id=str(res.inserted_id), status="invoiced")
    await audit(c["sponsor_id"], "invoice.issue", "invoice", str(res.inserted_id), number=doc["number"])
    return doc


# ---------------- providers ----------------
async def _provider_order(provider: str, payment: dict, invoice: dict, organizer_profile: dict) -> dict:
    if provider == "mock":
        return {"mock": True}
    if provider == "offline_only":
        bank = organizer_profile.get("bank")
        if not bank:
            raise bad_request("The organiser has not added bank details yet. Ask them to complete their profile", "no_bank_details")
        return {
            "bank": {
                "account_name": bank["account_name"],
                "account_number": crypto.decrypt(bank["account_number_enc"]),
                "ifsc": bank["ifsc"],
                "bank_name": bank["bank_name"],
            },
            "reference": invoice["number"],
        }
    if provider == "razorpay":
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                json={
                    "amount": payment["amount_paise"],
                    "currency": "INR",
                    "receipt": invoice["number"][:40],
                    "notes": {"contract": invoice["contract_number"], "payment_id": str(payment["_id"])},
                },
            )
        if r.status_code >= 400:
            log.error("Razorpay order failed: %s %s", r.status_code, r.text[:300])
            raise bad_request("The payment gateway could not start this payment. Try again shortly", "gateway_error")
        order = r.json()
        return {"order_id": order["id"], "key_id": settings.razorpay_key_id, "amount": payment["amount_paise"], "currency": "INR"}
    raise bad_request("Online payments are not configured")


async def checkout(user: dict, contract_id: str, installment_id: str) -> dict:
    db = get_db()
    c = await contract_svc.get_contract(contract_id, user)
    if c["sponsor_id"] != user["id"]:
        raise forbidden("Only the sponsor pays")
    if c["status"] != "executed":
        raise bad_request("Payments open once both parties have signed")
    _, inst = _installment(c, installment_id)
    if inst["status"] in ("awaiting_confirmation", "held", "released", "settled", "refunded"):
        raise conflict("This installment is already paid or was refunded", "already_paid")
    await contract_svc._require_both_verified(c["sponsor_id"], c["organizer_id"])
    organizer_profile = await profiles.get_profile(c["organizer_id"])
    invoice = await _ensure_invoice(c, inst)
    tax = invoice["tax"]
    provider = settings.payment_provider
    fee, fee_gst = (0, 0) if provider == "offline_only" else _fee(invoice["taxable_value"])

    await db.payments.update_many(
        {"contract_id": contract_id, "installment_id": installment_id, "status": "created"}, {"$set": {"status": "abandoned"}}
    )
    payment = {
        "contract_id": contract_id,
        "installment_id": installment_id,
        "invoice_id": str(invoice["_id"]),
        "sponsor_id": c["sponsor_id"],
        "organizer_id": c["organizer_id"],
        "provider": provider,
        "amount_paise": tax["payable_to_organizer"],
        "currency": "INR",
        "status": "created",
        "fee_paise": fee,
        "fee_gst_paise": fee_gst,
        "net_to_organizer_paise": tax["payable_to_organizer"] - fee - fee_gst,
        "created_at": utcnow(),
    }
    res = await db.payments.insert_one(payment)
    payment["_id"] = res.inserted_id
    try:
        payload = await _provider_order(provider, payment, invoice, organizer_profile or {})
    except Exception:
        await db.payments.delete_one({"_id": payment["_id"]})
        raise
    if provider == "razorpay":
        await db.payments.update_one({"_id": payment["_id"]}, {"$set": {"provider_order_id": payload["order_id"]}})
    await _set_installment(c["_id"], installment_id, payment_id=str(payment["_id"]))
    return {"payment": await payment_out(payment), "invoice": invoice_out(invoice), "provider": provider, "provider_payload": payload}


# ---------------- state changes ----------------
async def _mark_paid(payment: dict, *, offline: bool, provider_payment_id: str | None = None) -> dict:
    db = get_db()
    if payment["status"] not in PAYABLE_STATES:
        # Already paid, refunded, abandoned or failed for good: a replayed webhook or signature must not revive it.
        return payment
    contract = await db.contracts.find_one({"_id": oid(payment["contract_id"])})
    inst_now = next((i for i in (contract or {}).get("installments", []) if i["id"] == payment["installment_id"]), None)
    if inst_now and inst_now["status"] in ("awaiting_confirmation", "held", "released", "settled", "refunded") and inst_now.get("payment_id") != str(payment["_id"]):
        log.error("Ignoring payment %s: installment %s is already covered by another payment", payment["_id"], payment["installment_id"])
        return payment
    new_status = "paid" if offline else "captured"
    now = utcnow()
    res = await db.payments.update_one(
        {"_id": payment["_id"], "status": {"$in": list(PAYABLE_STATES)}},
        {"$set": {"status": new_status, "paid_at": now, "provider_payment_id": provider_payment_id, "settlement": "settled" if offline else "held"}},
    )
    if res.modified_count == 0:
        return await db.payments.find_one({"_id": payment["_id"]})
    c = await db.contracts.find_one({"_id": oid(payment["contract_id"])})
    await _set_installment(c["_id"], payment["installment_id"], status="settled" if offline else "held", paid_at=now)
    await db.invoices.update_one({"_id": oid(payment["invoice_id"])}, {"$set": {"status": "paid", "paid_at": now}})
    await audit(payment["sponsor_id"], "payment.paid", "payment", str(payment["_id"]), amount=payment["amount_paise"], provider=payment["provider"])
    await notify(
        payment["organizer_id"],
        "payment_received",
        "Sponsorship payment received" if offline else "Sponsorship payment received and held safely",
        c["terms"]["event_title"],
        f"/contracts/{c['_id']}",
        email=True,
    )
    await notify(payment["sponsor_id"], "payment_confirmed", "Payment confirmed", c["terms"]["event_title"], f"/contracts/{c['_id']}")
    await _check_completion(c["_id"])
    return await db.payments.find_one({"_id": payment["_id"]})


async def _get_payment(payment_id: str, user: dict, role: str | None = None) -> dict:
    p = await get_db().payments.find_one({"_id": oid(payment_id, "Payment")})
    if not p or user["id"] not in (p["sponsor_id"], p["organizer_id"]):
        raise not_found("Payment not found")
    if role == "sponsor" and p["sponsor_id"] != user["id"]:
        raise forbidden("Only the sponsor can do this")
    if role == "organizer" and p["organizer_id"] != user["id"]:
        raise forbidden("Only the organiser can do this")
    return p


async def mock_capture(user: dict, payment_id: str) -> dict:
    if settings.payment_provider != "mock" or settings.is_production:
        raise forbidden("Test payments are disabled")
    p = await _get_payment(payment_id, user, "sponsor")
    if p["provider"] != "mock" or p["status"] != "created":
        raise bad_request("This payment cannot be completed")
    return await _mark_paid(p, offline=False, provider_payment_id=f"mock_{p['_id']}")


async def razorpay_verify(user: dict, payment_id: str, rp_order_id: str, rp_payment_id: str, signature: str) -> dict:
    p = await _get_payment(payment_id, user, "sponsor")
    if p["provider"] != "razorpay" or p.get("provider_order_id") != rp_order_id:
        raise bad_request("This payment does not match the order")
    expected = hmac.new(settings.razorpay_key_secret.encode(), f"{rp_order_id}|{rp_payment_id}".encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise bad_request("Payment signature could not be verified", "bad_signature")
    return await _mark_paid(p, offline=False, provider_payment_id=rp_payment_id)


async def razorpay_webhook(raw: bytes, signature: str | None) -> None:
    if not settings.razorpay_webhook_secret or not signature:
        raise forbidden("Webhook is not configured")
    expected = hmac.new(settings.razorpay_webhook_secret.encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise forbidden("Bad signature")
    import json

    event = json.loads(raw)
    entity = (event.get("payload") or {}).get("payment", {}).get("entity", {})
    order_id = entity.get("order_id")
    if not order_id:
        return
    p = await get_db().payments.find_one({"provider_order_id": order_id})
    if not p:
        return
    if event.get("event") in ("payment.captured", "order.paid"):
        if entity.get("amount") != p["amount_paise"]:
            log.error("Webhook amount mismatch for %s", p["_id"])
            return
        await _mark_paid(p, offline=False, provider_payment_id=entity.get("id"))
    elif event.get("event") == "payment.failed" and p["status"] == "created":
        await get_db().payments.update_one({"_id": p["_id"]}, {"$set": {"status": "failed"}})


async def offline_proof(user: dict, payment_id: str, utr: str, paid_on: date, proof_upload_id: str | None) -> dict:
    p = await _get_payment(payment_id, user, "sponsor")
    if p["provider"] != "offline_only" or p["status"] not in ("created", "rejected"):
        raise bad_request("This payment is not waiting for a bank transfer")
    if paid_on > date.today():
        raise bad_request("The payment date cannot be in the future")
    if proof_upload_id:
        up = await get_db().uploads.find_one({"_id": oid(proof_upload_id, "File")})
        if not up or up["owner_id"] != user["id"] or up["kind"] != "payment_proof" or up.get("contract_id") not in (None, p["contract_id"]):
            raise bad_request("That proof was not uploaded by you")
    await get_db().payments.update_one(
        {"_id": p["_id"]},
        {"$set": {"status": "awaiting_confirmation", "offline": {"utr": utr, "paid_on": paid_on.isoformat(), "proof_upload_id": proof_upload_id, "submitted_at": utcnow()}}},
    )
    c = await get_db().contracts.find_one({"_id": oid(p["contract_id"])})
    await _set_installment(c["_id"], p["installment_id"], status="awaiting_confirmation")
    await notify(p["organizer_id"], "payment_proof", "Sponsor says payment was sent. Please confirm", f"UTR {utr}", f"/contracts/{c['_id']}", email=True)
    return await get_db().payments.find_one({"_id": p["_id"]})


async def offline_answer(user: dict, payment_id: str, confirm: bool, reason: str | None) -> dict:
    p = await _get_payment(payment_id, user, "organizer")
    if p["provider"] != "offline_only" or p["status"] != "awaiting_confirmation":
        raise bad_request("There is no transfer waiting for your confirmation")
    if confirm:
        return await _mark_paid(p, offline=True, provider_payment_id=(p.get("offline") or {}).get("utr"))
    await get_db().payments.update_one({"_id": p["_id"]}, {"$set": {"status": "rejected", "reject_reason": reason or "Not received"}})
    c = await get_db().contracts.find_one({"_id": oid(p["contract_id"])})
    await _set_installment(c["_id"], p["installment_id"], status="invoiced")
    await notify(p["sponsor_id"], "payment_rejected", "The organiser could not match your transfer", reason or "", f"/contracts/{c['_id']}", email=True)
    return await get_db().payments.find_one({"_id": p["_id"]})


async def _check_completion(contract_oid) -> None:
    db = get_db()
    c = await db.contracts.find_one({"_id": contract_oid})
    if not c or c["status"] != "executed":
        return
    if all(i["status"] in ("settled", "refunded") for i in c["installments"]):
        await db.contracts.update_one(
            {"_id": c["_id"]},
            {"$set": {"status": "completed", "updated_at": utcnow()}, "$push": {"history": {"at": utcnow(), "by": None, "action": "completed", "note": "All payments settled"}}},
        )
        for uid in (c["sponsor_id"], c["organizer_id"]):
            await notify(uid, "contract_completed", f"Contract {c['number']} is complete", "Leave a review for the other party", f"/contracts/{c['_id']}")


# ---------------- delivery, release, dispute ----------------
async def submit_delivery(user: dict, contract_id: str, note: str) -> dict:
    c = await contract_svc.get_contract(contract_id, user)
    if c["organizer_id"] != user["id"] or c["status"] != "executed":
        raise forbidden("Only the organiser of a signed contract can submit proof of delivery")
    delivery = {"note": note, "submitted_at": utcnow()}
    await get_db().contracts.update_one({"_id": c["_id"]}, {"$set": {"escrow.delivery": delivery, "updated_at": utcnow()}})
    await notify(c["sponsor_id"], "delivery_submitted", "Organiser submitted proof of delivery", note[:140], f"/contracts/{c['_id']}", email=True)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def _release_contract(c: dict, by: str | None, reason: str) -> int:
    n = 0
    now = utcnow()
    for inst in c["installments"]:
        if inst["status"] != "held" or not inst.get("payment_id"):
            continue
        payment = await get_db().payments.find_one({"_id": oid(inst["payment_id"])})
        if not payment or payment["status"] != "captured":
            continue
        await get_db().payments.update_one(
            {"_id": payment["_id"]}, {"$set": {"settlement": "released", "released_at": now, "payout": {"status": "pending", "amount_paise": max(0, payment["net_to_organizer_paise"] - payment.get("refunded_paise", 0))}}}
        )
        await _set_installment(c["_id"], inst["id"], status="released")
        n += 1
    if n:
        await get_db().contracts.update_one({"_id": c["_id"]}, {"$set": {"escrow.released_at": now}, "$push": {"history": {"at": now, "by": by, "action": "released", "note": reason}}})
        await notify(c["organizer_id"], "payment_released", "Held money released to you. Payout is being processed", c["terms"]["event_title"], f"/contracts/{c['_id']}", email=True)
        async for admin in get_db().users.find({"role": "admin", "is_active": True}):
            await notify(admin["_id"], "payout_due", f"Payout due for {c['number']}", "", "/admin")
    return n


async def release(user: dict, contract_id: str) -> dict:
    c = await contract_svc.get_contract(contract_id, user)
    if c["sponsor_id"] != user["id"]:
        raise forbidden("Only the sponsor can release held money")
    if (c.get("escrow") or {}).get("dispute", {}).get("status") == "open":
        raise bad_request("A dispute is open. The platform team will resolve it", "dispute_open")
    if await _release_contract(c, user["id"], "Sponsor confirmed delivery") == 0:
        raise bad_request("There is no held money to release")
    await audit(user["id"], "escrow.release", "contract", contract_id)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def dispute(user: dict, contract_id: str, reason: str) -> dict:
    c = await contract_svc.get_contract(contract_id, user)
    if c["sponsor_id"] != user["id"]:
        raise forbidden("Only the sponsor can raise a payment dispute")
    if not any(i["status"] == "held" for i in c["installments"]):
        raise bad_request("There is no held money to dispute")
    d = {"status": "open", "reason": reason, "raised_at": utcnow()}
    await get_db().contracts.update_one(
        {"_id": c["_id"]}, {"$set": {"escrow.dispute": d, "updated_at": utcnow()}, "$push": {"history": {"at": utcnow(), "by": user["id"], "action": "dispute", "note": reason}}}
    )
    await notify(c["organizer_id"], "dispute_opened", "The sponsor raised a dispute", reason[:140], f"/contracts/{c['_id']}", email=True)
    async for admin in get_db().users.find({"role": "admin", "is_active": True}):
        await notify(admin["_id"], "dispute_opened", f"Dispute on {c['number']}", reason[:140], "/admin")
    await audit(user["id"], "escrow.dispute", "contract", contract_id, reason=reason)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def auto_release_due() -> int:
    """Run periodically. Releases held money once the event ended `auto_release_days` ago, unless disputed."""
    cutoff = (date.today() - timedelta(days=settings.auto_release_days)).isoformat()
    total = 0
    async for c in get_db().contracts.find({"status": "executed", "terms.event_end": {"$lte": cutoff, "$ne": None}}):
        if (c.get("escrow") or {}).get("dispute", {}).get("status") == "open":
            continue
        total += await _release_contract(c, None, f"Released automatically {settings.auto_release_days} days after the event")
    return total


# ---------------- admin ----------------
async def admin_payout(admin: dict, payment_id: str, utr: str) -> dict:
    p = await get_db().payments.find_one({"_id": oid(payment_id, "Payment")})
    if not p or p.get("settlement") != "released" or (p.get("payout") or {}).get("status") != "pending":
        raise bad_request("This payment has no pending payout")
    now = utcnow()
    await get_db().payments.update_one(
        {"_id": p["_id"]}, {"$set": {"settlement": "settled", "payout.status": "paid", "payout.utr": utr, "payout.paid_at": now, "payout.by": admin["id"]}}
    )
    await _set_installment(oid(p["contract_id"]), p["installment_id"], status="settled")
    await _check_completion(oid(p["contract_id"]))
    await notify(p["organizer_id"], "payout_paid", "Payout sent to your bank account", f"UTR {utr}", f"/contracts/{p['contract_id']}", email=True)
    await audit(admin["id"], "payout.paid", "payment", payment_id, utr=utr)
    return await get_db().payments.find_one({"_id": p["_id"]})


async def admin_resolve_dispute(admin: dict, contract_id: str, action: str, note: str) -> dict:
    c = await get_db().contracts.find_one({"_id": oid(contract_id, "Contract")})
    if not c or (c.get("escrow") or {}).get("dispute", {}).get("status") != "open":
        raise bad_request("There is no open dispute on this contract")
    if action == "release":
        await get_db().contracts.update_one({"_id": c["_id"]}, {"$set": {"escrow.dispute.status": "resolved_release", "escrow.dispute.note": note, "escrow.dispute.resolved_at": utcnow()}})
        c = await get_db().contracts.find_one({"_id": c["_id"]})
        await _release_contract(c, admin["id"], f"Dispute resolved: {note}")
    elif action == "refund":
        # Refund first. If the gateway fails the dispute stays open and this can be retried.
        async for p in get_db().payments.find({"contract_id": contract_id, "status": "captured", "settlement": "held"}):
            await admin_refund(admin, str(p["_id"]), None, note)
        await get_db().contracts.update_one({"_id": c["_id"]}, {"$set": {"escrow.dispute.status": "resolved_refund", "escrow.dispute.note": note, "escrow.dispute.resolved_at": utcnow()}})
    else:
        raise bad_request("Choose release or refund")
    for uid in (c["sponsor_id"], c["organizer_id"]):
        await notify(uid, "dispute_resolved", "Dispute resolved", note[:140], f"/contracts/{c['_id']}", email=True)
    await audit(admin["id"], "dispute.resolve", "contract", contract_id, resolution=action, note=note)
    return await get_db().contracts.find_one({"_id": c["_id"]})


async def admin_refund(admin: dict, payment_id: str, amount_paise: int | None, note: str) -> dict:
    p = await get_db().payments.find_one({"_id": oid(payment_id, "Payment")})
    if not p or p["status"] not in PAID_STATES:
        raise bad_request("Only paid payments can be refunded")
    if p.get("settlement") == "settled" and p["provider"] != "offline_only" and (p.get("payout") or {}).get("status") == "paid":
        raise bad_request("The organiser has already been paid out. Recover the money from them first, then record the refund manually", "already_paid_out")
    already = p.get("refunded_paise", 0)
    remaining = p["amount_paise"] - already
    amount = amount_paise or remaining
    if amount <= 0 or amount > remaining:
        raise bad_request(f"Refund amount is not valid. At most {remaining / 100:.2f} rupees can still be refunded", "refund_too_large")
    refund_ref = None
    if p["provider"] == "razorpay" and p.get("provider_payment_id"):
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.post(
                f"https://api.razorpay.com/v1/payments/{p['provider_payment_id']}/refund",
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                json={"amount": amount, "notes": {"reason": note[:200]}},
            )
        if r.status_code >= 400:
            log.error("Razorpay refund failed: %s %s", r.status_code, r.text[:300])
            raise bad_request("The payment gateway refused the refund", "gateway_error")
        refund_ref = r.json().get("id")
    now = utcnow()
    total_refunded = already + amount
    full = total_refunded == p["amount_paise"]
    await get_db().payments.update_one(
        {"_id": p["_id"]},
        {"$set": {"refunded_paise": total_refunded, "status": "refunded" if full else p["status"], "refund": {"amount_paise": amount, "note": note, "ref": refund_ref, "at": now, "by": admin["id"]}, "settlement": "refunded" if full else p.get("settlement")}},
    )
    if full:
        await _set_installment(oid(p["contract_id"]), p["installment_id"], status="refunded")
        await get_db().invoices.update_one({"_id": oid(p["invoice_id"])}, {"$set": {"status": "cancelled"}})
        await _check_completion(oid(p["contract_id"]))
    await notify(p["sponsor_id"], "refund", "A refund was issued", note[:140], f"/contracts/{p['contract_id']}", email=True)
    await audit(admin["id"], "payment.refund", "payment", payment_id, amount=amount, note=note)
    return await get_db().payments.find_one({"_id": p["_id"]})


# ---------------- tax records ----------------
async def record_tds(user: dict, payment_id: str, bsr: str, serial: str, deposited_on: date, amount_paise: int, certificate_upload_id: str | None) -> dict:
    p = await _get_payment(payment_id, user, "sponsor")
    inv = await get_db().invoices.find_one({"_id": oid(p["invoice_id"])})
    if not inv["tax"]["tds"]["applies"]:
        raise bad_request("No TDS applies to this payment")
    if p["status"] not in PAID_STATES + ("awaiting_confirmation",):
        raise bad_request("Record TDS after paying")
    if certificate_upload_id:
        up = await get_db().uploads.find_one({"_id": oid(certificate_upload_id, "File")})
        if not up or up["owner_id"] != user["id"] or up["kind"] != "tds_certificate" or up.get("contract_id") not in (None, p["contract_id"]):
            raise bad_request("That certificate was not uploaded by you")
    rec = {
        "bsr_code": bsr,
        "challan_serial": serial,
        "deposited_on": deposited_on.isoformat(),
        "amount_paise": amount_paise,
        "matches_expected": amount_paise == inv["tax"]["tds"]["amount"],
        "certificate_upload_id": certificate_upload_id,
        "recorded_at": utcnow(),
    }
    await get_db().payments.update_one({"_id": p["_id"]}, {"$set": {"tds_deposit": rec}})
    await notify(p["organizer_id"], "tds_recorded", "Sponsor recorded TDS deposit", f"Challan {serial}", f"/contracts/{p['contract_id']}")
    return await get_db().payments.find_one({"_id": p["_id"]})


async def record_rcm(user: dict, payment_id: str, reference: str, paid_on: date) -> dict:
    p = await _get_payment(payment_id, user, "sponsor")
    inv = await get_db().invoices.find_one({"_id": oid(p["invoice_id"])})
    if inv["tax"]["gst"]["mode"] != "rcm":
        raise bad_request("This payment has no reverse-charge GST")
    await get_db().payments.update_one({"_id": p["_id"]}, {"$set": {"rcm_gst": {"reference": reference, "paid_on": paid_on.isoformat(), "amount_paise": inv["tax"]["gst"]["total"], "recorded_at": utcnow()}}})
    return await get_db().payments.find_one({"_id": p["_id"]})


# ---------------- output ----------------
async def payment_out(p: dict) -> dict:
    out = to_api(p)
    out.pop("provider_order_id", None)
    return out


def invoice_out(inv: dict) -> dict:
    out = to_api({k: v for k, v in inv.items() if k not in ("supplier", "recipient")})
    out["supplier_name"] = inv["supplier"]["name"]
    out["recipient_name"] = inv["recipient"]["name"]
    return out
