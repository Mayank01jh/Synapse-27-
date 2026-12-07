from datetime import date

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import FileResponse
from pydantic import Field

from app.core.errors import bad_request, not_found
from app.core.ratelimit import rate_limit
from app.core.security import current_user, verified_email_user
from app.core.utils import oid, to_api, utcnow
from app.db.mongo import get_db
from app.schemas.common import ApiModel, Ok
from app.schemas.contract import (
    ContractCreateIn,
    ContractOut,
    ReasonIn,
    ReviewIn,
    SignIn,
    SignRequestOut,
    StampIn,
    TermsIn,
)
from app.services import connections as conns
from app.services import contract_pdf, contract_text, payments, profiles
from app.services import contracts as svc
from app.services.audit import audit
from app.services.uploads import file_path

router = APIRouter(tags=["contracts"])


class TaxPreviewIn(ApiModel):
    connection_id: str
    amount_paise: int = Field(ge=100_000, le=100_000_000_000)


class UtrIn(ApiModel):
    utr: str = Field(min_length=6, max_length=30, pattern=r"^[A-Za-z0-9]+$")
    paid_on: date
    proof_upload_id: str | None = None


class RazorpayVerifyIn(ApiModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class RejectIn(ApiModel):
    reason: str | None = Field(default=None, max_length=300)


class TdsIn(ApiModel):
    bsr_code: str = Field(pattern=r"^\d{7}$")
    challan_serial: str = Field(pattern=r"^\d{5}$")
    deposited_on: date
    amount_paise: int = Field(ge=0)
    certificate_upload_id: str | None = None


class RcmIn(ApiModel):
    reference: str = Field(min_length=4, max_length=60)
    paid_on: date


class DeliveryIn(ApiModel):
    note: str = Field(min_length=10, max_length=2000)


async def _out(c: dict, user: dict) -> dict:
    return await svc.contract_out(c, user["id"])


@router.post("/contracts/tax-preview")
async def tax_preview(body: TaxPreviewIn, user: dict = Depends(current_user)):
    from app.services.tax import compute_tax

    conn = await conns.get_for_member(body.connection_id, user["id"])
    other = conns.other_id(conn, user["id"])
    mine, theirs = await profiles.get_profile(user["id"]), await profiles.get_profile(other)
    if not mine or not theirs:
        raise bad_request("Both profiles must be complete to preview taxes")
    sponsor, organizer = (mine, theirs) if user["role"] == "sponsor" else (theirs, mine)
    return compute_tax(body.amount_paise, profiles.tax_party(sponsor), profiles.tax_party(organizer)).to_dict()


@router.post("/contracts", response_model=ContractOut, status_code=201, dependencies=[Depends(rate_limit("contract", 30, 3600))])
async def create_contract(body: ContractCreateIn, user: dict = Depends(verified_email_user)):
    terms = TermsIn.model_validate(body.model_dump(exclude={"connection_id"}))
    c = await svc.create(user, body.connection_id, terms)
    return await _out(c, user)


@router.get("/contracts", response_model=list[ContractOut])
async def list_contracts(status: str | None = None, connection_id: str | None = None, user: dict = Depends(current_user)):
    flt: dict = {"$or": [{"sponsor_id": user["id"]}, {"organizer_id": user["id"]}]}
    if status:
        flt["status"] = status
    if connection_id:
        flt["connection_id"] = connection_id
    docs = await get_db().contracts.find(flt).sort([("updated_at", -1)]).to_list(200)
    return [await _out(c, user) for c in docs]


@router.get("/contracts/{contract_id}", response_model=ContractOut)
async def get_contract(contract_id: str, user: dict = Depends(current_user)):
    return await _out(await svc.get_contract(contract_id, user, allow_admin=True), user)


@router.put("/contracts/{contract_id}", response_model=ContractOut)
async def revise_contract(contract_id: str, body: TermsIn, user: dict = Depends(verified_email_user)):
    return await _out(await svc.revise(user, contract_id, body), user)


@router.post("/contracts/{contract_id}/agree", response_model=ContractOut)
async def agree(contract_id: str, user: dict = Depends(verified_email_user)):
    return await _out(await svc.agree(user, contract_id), user)


@router.post("/contracts/{contract_id}/decline", response_model=ContractOut)
async def decline(contract_id: str, body: ReasonIn, user: dict = Depends(current_user)):
    return await _out(await svc.decline(user, contract_id, body.reason), user)


@router.get("/contracts/{contract_id}/text")
async def contract_clauses(contract_id: str, user: dict = Depends(current_user)):
    c = await svc.get_contract(contract_id, user, allow_admin=True)
    return {"clauses": contract_text.clauses(c)}


@router.post("/contracts/{contract_id}/sign/request-otp", response_model=SignRequestOut, dependencies=[Depends(rate_limit("signotp", 10, 600))])
async def sign_otp(contract_id: str, user: dict = Depends(verified_email_user)):
    return {"sent_to": await svc.request_sign_otp(user, contract_id), "expires_in_minutes": 10}


@router.post("/contracts/{contract_id}/sign", response_model=ContractOut, dependencies=[Depends(rate_limit("sign", 20, 600))])
async def sign(contract_id: str, body: SignIn, request: Request, user: dict = Depends(verified_email_user)):
    ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else None)
    c = await svc.sign(user, contract_id, body.code, body.typed_name, ip, request.headers.get("user-agent", ""))
    return await _out(c, user)


@router.post("/contracts/{contract_id}/stamp", response_model=ContractOut)
async def stamp(contract_id: str, body: StampIn, user: dict = Depends(current_user)):
    return await _out(await svc.record_stamp(user, contract_id, body.certificate_no, body.state, body.amount_paise), user)


@router.post("/contracts/{contract_id}/cancel", response_model=ContractOut)
async def cancel(contract_id: str, body: ReasonIn, user: dict = Depends(current_user)):
    return await _out(await svc.cancel(user, contract_id, body.reason), user)


@router.post("/contracts/{contract_id}/cancel/accept", response_model=ContractOut)
async def cancel_accept(contract_id: str, user: dict = Depends(current_user)):
    return await _out(await svc.answer_cancellation(user, contract_id, True), user)


@router.post("/contracts/{contract_id}/cancel/decline", response_model=ContractOut)
async def cancel_decline(contract_id: str, user: dict = Depends(current_user)):
    return await _out(await svc.answer_cancellation(user, contract_id, False), user)


@router.get("/contracts/{contract_id}/pdf")
async def contract_pdf_file(contract_id: str, user: dict = Depends(current_user)):
    c = await svc.get_contract(contract_id, user, allow_admin=True)
    if c.get("pdf_upload_id"):
        up = await get_db().uploads.find_one({"_id": oid(c["pdf_upload_id"], "File")})
        if up:
            return FileResponse(file_path(up), media_type="application/pdf", filename=up["filename"], content_disposition_type="inline")
    pdf = contract_pdf.contract_pdf(c, executed=False)
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{c["number"]}-draft.pdf"'})


# ---------------- delivery / escrow ----------------
@router.post("/contracts/{contract_id}/delivery", response_model=ContractOut)
async def delivery(contract_id: str, body: DeliveryIn, user: dict = Depends(current_user)):
    return await _out(await payments.submit_delivery(user, contract_id, body.note), user)


@router.post("/contracts/{contract_id}/release", response_model=ContractOut)
async def release(contract_id: str, user: dict = Depends(current_user)):
    return await _out(await payments.release(user, contract_id), user)


@router.post("/contracts/{contract_id}/dispute", response_model=ContractOut)
async def dispute(contract_id: str, body: ReasonIn, user: dict = Depends(current_user)):
    return await _out(await payments.dispute(user, contract_id, body.reason), user)


# ---------------- payments ----------------
@router.post("/contracts/{contract_id}/installments/{installment_id}/checkout")
async def checkout(contract_id: str, installment_id: str, user: dict = Depends(verified_email_user)):
    return await payments.checkout(user, contract_id, installment_id)


@router.post("/payments/{payment_id}/mock-capture")
async def mock_capture(payment_id: str, user: dict = Depends(current_user)):
    return await payments.payment_out(await payments.mock_capture(user, payment_id))


@router.post("/payments/{payment_id}/razorpay-verify")
async def razorpay_verify(payment_id: str, body: RazorpayVerifyIn, user: dict = Depends(current_user)):
    p = await payments.razorpay_verify(user, payment_id, body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature)
    return await payments.payment_out(p)


@router.post("/payments/{payment_id}/offline-proof")
async def offline_proof(payment_id: str, body: UtrIn, user: dict = Depends(current_user)):
    return await payments.payment_out(await payments.offline_proof(user, payment_id, body.utr.upper(), body.paid_on, body.proof_upload_id))


@router.post("/payments/{payment_id}/offline-confirm")
async def offline_confirm(payment_id: str, user: dict = Depends(current_user)):
    return await payments.payment_out(await payments.offline_answer(user, payment_id, True, None))


@router.post("/payments/{payment_id}/offline-reject")
async def offline_reject(payment_id: str, body: RejectIn, user: dict = Depends(current_user)):
    return await payments.payment_out(await payments.offline_answer(user, payment_id, False, body.reason))


@router.post("/payments/{payment_id}/tds")
async def record_tds(payment_id: str, body: TdsIn, user: dict = Depends(current_user)):
    p = await payments.record_tds(user, payment_id, body.bsr_code, body.challan_serial, body.deposited_on, body.amount_paise, body.certificate_upload_id)
    return await payments.payment_out(p)


@router.post("/payments/{payment_id}/rcm")
async def record_rcm(payment_id: str, body: RcmIn, user: dict = Depends(current_user)):
    return await payments.payment_out(await payments.record_rcm(user, payment_id, body.reference, body.paid_on))


@router.get("/contracts/{contract_id}/payments")
async def contract_payments(contract_id: str, user: dict = Depends(current_user)):
    c = await svc.get_contract(contract_id, user, allow_admin=True)
    pays = await get_db().payments.find({"contract_id": str(c["_id"]), "status": {"$ne": "abandoned"}}).sort([("created_at", 1)]).to_list(100)
    invs = await get_db().invoices.find({"contract_id": str(c["_id"])}).sort([("issued_at", 1)]).to_list(100)
    return {"payments": [await payments.payment_out(p) for p in pays], "invoices": [payments.invoice_out(i) for i in invs]}


@router.get("/me/payments")
async def my_payments(user: dict = Depends(current_user)):
    flt = {"$or": [{"sponsor_id": user["id"]}, {"organizer_id": user["id"]}], "status": {"$nin": ["abandoned", "created"]}}
    pays = await get_db().payments.find(flt).sort([("created_at", -1)]).to_list(200)
    invs = {str(i["_id"]): i async for i in get_db().invoices.find({"_id": {"$in": [oid(p["invoice_id"]) for p in pays]}})}
    out = []
    for p in pays:
        row = await payments.payment_out(p)
        inv = invs.get(p["invoice_id"])
        row["invoice_number"] = inv["number"] if inv else None
        row["contract_number"] = inv["contract_number"] if inv else None
        out.append(row)
    return out


@router.get("/invoices/{invoice_id}/pdf")
async def invoice_pdf(invoice_id: str, user: dict = Depends(current_user)):
    inv = await get_db().invoices.find_one({"_id": oid(invoice_id, "Invoice")})
    if not inv or (user["id"] not in (inv["sponsor_id"], inv["organizer_id"]) and user["role"] != "admin"):
        raise not_found("Invoice not found")
    pdf = contract_pdf.invoice_pdf(inv)
    name = inv["number"].replace("/", "-")
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{name}.pdf"'})


@router.post("/webhooks/razorpay", include_in_schema=False)
async def razorpay_webhook(request: Request):
    await payments.razorpay_webhook(await request.body(), request.headers.get("x-razorpay-signature"))
    return {"ok": True}


# ---------------- reviews ----------------
@router.post("/contracts/{contract_id}/review", response_model=Ok)
async def review(contract_id: str, body: ReviewIn, user: dict = Depends(current_user)):
    c = await svc.get_contract(contract_id, user)
    if c["status"] != "completed":
        raise bad_request("You can review once the contract is complete")
    subject = c["organizer_id"] if user["id"] == c["sponsor_id"] else c["sponsor_id"]
    if await get_db().reviews.find_one({"contract_id": contract_id, "reviewer_id": user["id"]}):
        raise bad_request("You already reviewed this contract")
    await get_db().reviews.insert_one(
        {"contract_id": contract_id, "reviewer_id": user["id"], "subject_id": subject, "rating": body.rating, "comment": body.comment, "created_at": utcnow()}
    )
    await audit(user["id"], "review.create", "contract", contract_id, rating=body.rating)
    return Ok(message="Thanks for your review")


@router.get("/profiles/{user_id}/reviews")
async def profile_reviews(user_id: str, _: dict = Depends(current_user)):
    docs = await get_db().reviews.find({"subject_id": user_id}).sort([("created_at", -1)]).to_list(50)
    out = []
    for r in docs:
        p = await profiles.get_profile(r["reviewer_id"])
        out.append({"rating": r["rating"], "comment": r.get("comment"), "created_at": r["created_at"], "reviewer": (p or {}).get("display_name", "Member")})
    return to_api(out)


