from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.core.errors import bad_request, not_found
from app.core.security import current_user, optional_user
from app.core.utils import clamp_page, oid, regex_contains, utcnow
from app.db.mongo import get_db
from app.schemas.common import Page
from app.schemas.profile import ProfileIn, ProfileOut, PublicProfileOut, VerificationSubmitIn
from app.services import profiles as svc

router = APIRouter(tags=["profiles"])


@router.get("/profile/me", response_model=ProfileOut)
async def my_profile(user: dict = Depends(current_user)):
    return svc.profile_out(await svc.get_profile(user["id"]), user["id"], user["role"])


@router.put("/profile/me", response_model=ProfileOut)
async def save_my_profile(body: ProfileIn, user: dict = Depends(current_user)):
    if user["role"] == "admin":
        raise bad_request("Admin accounts do not have a public profile")
    profile = await svc.upsert_profile(user, body)
    return svc.profile_out(profile, user["id"], user["role"])


@router.post("/profile/me/verification", response_model=ProfileOut)
async def submit_for_verification(body: VerificationSubmitIn, user: dict = Depends(current_user)):
    profile = await svc.get_profile(user["id"])
    if not svc.is_complete(profile):
        raise bad_request("Complete your profile before submitting for verification", "profile_incomplete")
    if profile["verification"]["status"] == "pending":
        raise bad_request("Your documents are already under review", "already_pending")
    if profile["verification"]["status"] == "verified":
        raise bad_request("Your profile is already verified", "already_verified")
    docs = []
    for upload_id in body.document_ids:
        up = await get_db().uploads.find_one({"_id": oid(upload_id, "File")})
        if not up or up["owner_id"] != user["id"] or up["kind"] != "verification_doc":
            raise bad_request("One of the documents was not uploaded by you")
        docs.append(
            {"id": upload_id, "kind": up["doc_kind"], "filename": up["filename"], "uploaded_at": up["created_at"]}
        )
    kinds = {d["kind"] for d in docs}
    if "pan_card" not in kinds:
        raise bad_request("Upload a copy of the PAN card for the entity you registered", "pan_card_required")
    if profile.get("gstin") and "gst_certificate" not in kinds:
        raise bad_request("You entered a GSTIN, so upload the GST registration certificate too", "gst_certificate_required")
    verification = {
        **profile["verification"],
        "status": "pending",
        "submitted_at": utcnow(),
        "reviewed_at": None,
        "reason": None,
        "documents": docs,
    }
    await get_db().profiles.update_one({"user_id": user["id"]}, {"$set": {"verification": verification}})
    from app.services.notify import notify

    admins = get_db().users.find({"role": "admin", "is_active": True})
    async for admin in admins:
        await notify(admin["_id"], "verification_submitted", "New verification to review", profile["display_name"], "/admin")
    return svc.profile_out(await svc.get_profile(user["id"]), user["id"], user["role"])


@router.get("/profiles/{user_id}", response_model=PublicProfileOut)
async def public_profile(user_id: str, viewer: dict | None = Depends(optional_user)):
    profile = await svc.get_profile(user_id)
    if not profile or not svc.is_complete(profile):
        raise not_found("Profile not found")
    return await svc.public_profile(profile, viewer["id"] if viewer else None)


@router.get("/directory", response_model=Page[PublicProfileOut])
async def directory(
    kind: Literal["sponsor", "organizer"],
    q: Annotated[str | None, Query(max_length=80)] = None,
    sector: str | None = None,
    interest: str | None = None,
    state: str | None = None,
    verified_only: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=48),
    viewer: dict = Depends(current_user),
):
    flt: dict = {"kind": kind, "listed_in_directory": True, "pan_enc": {"$exists": True}, "display_name": {"$not": {"$regex": "^Deleted account"}}}
    if q:
        rx = regex_contains(q)
        flt["$or"] = [{"display_name": rx}, {"brand_name": rx}, {"tagline": rx}, {"city": rx}]
    if sector:
        flt["sectors"] = sector
    if interest:
        flt["interests"] = interest
    if state:
        flt["state"] = state
    if verified_only:
        flt["verification.status"] = "verified"
    page, page_size, skip = clamp_page(page, page_size, 48)
    db = get_db()
    total = await db.profiles.count_documents(flt)
    docs = await db.profiles.find(flt).sort([("verification.status", -1), ("updated_at", -1)]).skip(skip).limit(page_size).to_list(page_size)
    items = [await svc.public_profile(d, viewer["id"]) for d in docs if d["user_id"] != viewer["id"]]
    return {"items": items, "total": total, "page": page, "page_size": page_size}
