from datetime import date
from decimal import Decimal
from typing import Any

from app.core import crypto
from app.core.errors import bad_request, conflict, forbidden
from app.core.utils import oid, to_api, utcnow
from app.db.mongo import get_db
from app.models.constants import ENTITY_TYPES, STATES
from app.schemas.profile import ProfileIn
from app.services import identity
from app.services.tax import Party

CRITICAL_FIELDS = ("display_name", "entity_type", "pan", "gstin")


async def get_profile(user_id: str) -> dict | None:
    return await get_db().profiles.find_one({"user_id": str(user_id)})


def is_verified(profile: dict | None) -> bool:
    return bool(profile and profile.get("verification", {}).get("status") == "verified")


def missing_fields(profile: dict | None) -> list[str]:
    if not profile:
        return ["display_name", "entity_type", "city", "state", "address", "pan", "signatory_name"]
    required = ["display_name", "entity_type", "city", "state", "address", "pan_enc", "signatory_name", "signatory_designation"]
    return [f.replace("_enc", "") for f in required if not profile.get(f)]


def is_complete(profile: dict | None) -> bool:
    return not missing_fields(profile)


async def upsert_profile(user: dict, data: ProfileIn) -> dict:
    db = get_db()
    uid = user["id"]
    role = user["role"]
    existing = await get_profile(uid)

    pan_hash = crypto.blind_index(data.pan)
    clash = await db.profiles.find_one({"pan_hash": pan_hash, "user_id": {"$ne": uid}})
    if clash:
        raise conflict(
            "This PAN is already registered with another account. If this is a mistake, contact support",
            "pan_in_use",
        )

    for upload_id, expected in ((data.logo_upload_id, "logo"),):
        if upload_id:
            up = await db.uploads.find_one({"_id": oid(upload_id, "File")})
            if not up or up["owner_id"] != uid or up["kind"] != expected:
                raise bad_request("That image was not uploaded by you")

    doc: dict[str, Any] = {
        "user_id": uid,
        "kind": role,
        "display_name": data.display_name,
        "brand_name": data.brand_name,
        "entity_type": data.entity_type,
        "tagline": data.tagline,
        "about": data.about,
        "website": data.website,
        "city": data.city,
        "state": data.state,
        "address": data.address,
        "pan_enc": crypto.encrypt(data.pan),
        "pan_hash": pan_hash,
        "gstin": data.gstin,
        "signatory_name": data.signatory_name,
        "signatory_designation": data.signatory_designation,
        "logo_upload_id": data.logo_upload_id,
        "instagram": data.instagram,
        "linkedin": data.linkedin,
        "listed_in_directory": data.listed_in_directory,
        "updated_at": utcnow(),
    }
    if role == "sponsor":
        doc.update(
            sectors=data.sectors,
            interests=data.interests,
            budget_min_paise=data.budget_min_paise,
            budget_max_paise=data.budget_max_paise,
            show_budget=data.show_budget,
            tax_audit_applicable=data.tax_audit_applicable,
        )
    else:
        if data.bank:  # omitted bank details leave the saved ones untouched (the form only shows them masked)
            doc["bank"] = {
                "account_name": data.bank.account_name,
                "account_number_enc": crypto.encrypt(data.bank.account_number),
                "ifsc": data.bank.ifsc,
                "bank_name": data.bank.bank_name,
            }
        lower = None
        if data.lower_tds:
            lower = {
                "certificate_no": data.lower_tds.certificate_no,
                "rate_percent": data.lower_tds.rate_percent,
                "valid_till": data.lower_tds.valid_till.isoformat(),
            }
        doc.update(
            organizer_kind=data.organizer_kind,
            track_record=data.track_record,
            audience_reach=data.audience_reach,
            lower_tds=lower,
            interests=data.interests,
        )

    checks = identity.run_checks(data.pan, data.gstin or "", data.entity_type)
    verification = (existing or {}).get("verification") or {"status": "unverified", "documents": []}
    if existing:
        old_pan = crypto.decrypt(existing.get("pan_enc"))
        changed = (
            existing.get("display_name") != data.display_name
            or existing.get("entity_type") != data.entity_type
            or old_pan != data.pan
            or (existing.get("gstin") or None) != data.gstin
        )
        if changed and verification.get("status") in ("verified", "pending"):
            verification = {**verification, "status": "unverified", "reason": "Legal details changed. Submit again for review."}
    verification["checks"] = checks
    doc["verification"] = verification

    await db.profiles.update_one(
        {"user_id": uid},
        {"$set": doc, "$setOnInsert": {"created_at": utcnow()}},
        upsert=True,
    )
    return await get_profile(uid)


def profile_out(profile: dict | None, user_id: str, kind: str) -> dict:
    if not profile:
        return {
            "user_id": user_id,
            "kind": kind,
            "complete": False,
            "missing": missing_fields(None),
        }
    out = to_api({k: v for k, v in profile.items() if k not in ("pan_enc", "pan_hash", "bank")})
    out["pan_masked"] = crypto.mask_pan(crypto.decrypt(profile.get("pan_enc")))
    bank = profile.get("bank")
    if bank:
        out["bank_masked"] = {
            "account_name": bank["account_name"],
            "account_number": crypto.mask_account(crypto.decrypt(bank["account_number_enc"])),
            "ifsc": bank["ifsc"],
            "bank_name": bank["bank_name"],
        }
    out["complete"] = is_complete(profile)
    out["missing"] = missing_fields(profile)
    return out


async def public_profile(profile: dict, viewer_id: str | None = None) -> dict:
    db = get_db()
    uid = profile["user_id"]
    user = await db.users.find_one({"_id": oid(uid, "User")})
    out = {
        "user_id": uid,
        "kind": profile["kind"],
        "display_name": profile["display_name"],
        "brand_name": profile.get("brand_name"),
        "entity_type": profile["entity_type"],
        "entity_label": ENTITY_TYPES.get(profile["entity_type"], ""),
        "tagline": profile.get("tagline"),
        "about": profile.get("about"),
        "website": profile.get("website"),
        "city": profile.get("city", ""),
        "state": profile.get("state", ""),
        "state_name": STATES.get(profile.get("state", ""), ""),
        "logo_upload_id": profile.get("logo_upload_id"),
        "instagram": profile.get("instagram"),
        "linkedin": profile.get("linkedin"),
        "sectors": profile.get("sectors", []),
        "interests": profile.get("interests", []),
        "organizer_kind": profile.get("organizer_kind"),
        "track_record": profile.get("track_record"),
        "audience_reach": profile.get("audience_reach"),
        "verified": is_verified(profile),
        "member_since": user["created_at"] if user else None,
    }
    if profile.get("show_budget"):
        out["budget_min_paise"] = profile.get("budget_min_paise")
        out["budget_max_paise"] = profile.get("budget_max_paise")
    ratings = [r["rating"] async for r in db.reviews.find({"subject_id": uid})]
    out["rating_count"] = len(ratings)
    out["rating_avg"] = round(sum(ratings) / len(ratings), 1) if ratings else None
    out["completed_deals"] = await db.contracts.count_documents({"$or": [{"sponsor_id": uid}, {"organizer_id": uid}], "status": "completed"})
    if profile["kind"] == "organizer":
        out["events_count"] = await db.events.count_documents({"organizer_id": uid, "status": {"$in": ["published", "closed", "completed"]}})
    if viewer_id and viewer_id != uid:
        from app.core.utils import pair_key

        conn = await db.connections.find_one({"pair": pair_key(viewer_id, uid)})
        if conn:
            out["connection_status"] = conn["status"]
            out["connection_id"] = str(conn["_id"])
    return out


def tax_party(profile: dict) -> Party:
    lower = None
    lt = profile.get("lower_tds")
    if lt and lt.get("valid_till") and date.fromisoformat(lt["valid_till"]) >= date.today():
        lower = Decimal(str(lt["rate_percent"]))
    gstin = profile.get("gstin") or ""
    return Party(
        entity_type=profile["entity_type"],
        state_code=identity.state_from_gstin(gstin) or profile.get("state", ""),
        gstin=gstin,
        tax_audit_applicable=bool(profile.get("tax_audit_applicable")),
        lower_tds_rate=lower,
    )


def party_snapshot(profile: dict, user: dict) -> dict:
    """Frozen copy of a party's legal details, stored on the contract so later profile edits do not rewrite history."""
    return {
        "user_id": profile["user_id"],
        "name": profile["display_name"],
        "brand_name": profile.get("brand_name"),
        "entity_type": profile["entity_type"],
        "pan_enc": profile["pan_enc"],
        "gstin": profile.get("gstin"),
        "address": profile["address"],
        "city": profile["city"],
        "state": profile["state"],
        "signatory_name": profile["signatory_name"],
        "signatory_designation": profile["signatory_designation"],
        "email": user["email"],
        "tax_audit_applicable": bool(profile.get("tax_audit_applicable")),
        "lower_tds_rate": (
            profile["lower_tds"]["rate_percent"]
            if profile.get("lower_tds") and profile["lower_tds"].get("valid_till", "") >= date.today().isoformat()
            else None
        ),
    }


def tax_party_from_snapshot(snap: dict) -> Party:
    gstin = snap.get("gstin") or ""
    lower = snap.get("lower_tds_rate")
    return Party(
        entity_type=snap["entity_type"],
        state_code=identity.state_from_gstin(gstin) or snap.get("state", ""),
        gstin=gstin,
        tax_audit_applicable=bool(snap.get("tax_audit_applicable")),
        lower_tds_rate=Decimal(str(lower)) if lower is not None else None,
    )


async def require_kyc(user: dict) -> dict:
    """Contract and payment actions need a complete, admin-verified profile."""
    profile = await get_profile(user["id"])
    if not is_complete(profile):
        raise forbidden("Complete your profile before using contracts", "profile_incomplete")
    if not is_verified(profile):
        raise forbidden(
            "Your organisation needs to be verified before you can sign contracts or pay. Submit your documents under Verification",
            "not_verified",
        )
    return profile
