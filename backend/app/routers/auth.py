import contextlib

from fastapi import APIRouter, Depends, Request, Response

from app.core.config import settings
from app.core.errors import bad_request, conflict, forbidden, unauthorized
from app.core.ratelimit import rate_limit
from app.core.security import (
    REFRESH_COOKIE,
    clear_session_cookies,
    current_user,
    decode_token,
    hash_password,
    issue_session,
    validate_password_strength,
    verify_password,
)
from app.core.utils import oid, to_api, utcnow
from app.db.mongo import get_db
from app.schemas.auth import (
    ChangePasswordIn,
    CodeIn,
    DeleteAccountIn,
    LoginIn,
    PasswordResetConfirmIn,
    PasswordResetRequestIn,
    RegisterIn,
    UserOut,
)
from app.schemas.common import Ok
from app.services import otp, profiles
from app.services.mailer import send_email

router = APIRouter(prefix="/auth", tags=["auth"])

TERMS_VERSION = "2026-10"


async def _user_out(user: dict) -> dict:
    profile = await profiles.get_profile(user["id"])
    out = to_api({k: v for k, v in user.items() if k != "password_hash"})
    out["id"] = user["id"]
    out["profile_complete"] = profiles.is_complete(profile)
    out["verification_status"] = (profile or {}).get("verification", {}).get("status", "unverified")
    return out


async def _send_verification_code(user: dict) -> None:
    code = await otp.issue(user["id"], "verify_email")
    await send_email(
        user["email"],
        f"{settings.app_name}: your verification code",
        f"Your verification code is {code}. It expires in 10 minutes.\nIf you did not create an account, ignore this email.",
    )


@router.post("/register", response_model=UserOut, status_code=201, dependencies=[Depends(rate_limit("register", 10, 3600))])
async def register(body: RegisterIn, request: Request, response: Response):
    validate_password_strength(body.password)
    db = get_db()
    if await db.users.find_one({"email": body.email}):
        raise conflict("An account with this email already exists. Sign in instead", "email_taken")
    now = utcnow()
    doc = {
        "email": body.email,
        "password_hash": hash_password(body.password),
        "role": body.role,
        "full_name": body.full_name,
        "phone": body.phone,
        "is_active": True,
        "email_verified": False,
        "created_at": now,
        "consent": {
            "terms_version": TERMS_VERSION,
            "accepted_at": now,
            "ip": request.client.host if request.client else None,
        },
    }
    res = await db.users.insert_one(doc)
    doc["_id"] = res.inserted_id
    doc["id"] = str(res.inserted_id)
    await issue_session(response, doc["id"], request)
    with contextlib.suppress(Exception):  # a failed email must not block sign-up; the user can resend
        await _send_verification_code(doc)
    return await _user_out(doc)


@router.post("/login", response_model=UserOut, dependencies=[Depends(rate_limit("login", 10, 300))])
async def login(body: LoginIn, request: Request, response: Response):
    user = await get_db().users.find_one({"email": body.email})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise unauthorized("Email or password is incorrect")
    if not user.get("is_active", True):
        raise forbidden("This account has been deactivated. Contact support", "account_disabled")
    user["id"] = str(user["_id"])
    await get_db().users.update_one({"_id": user["_id"]}, {"$set": {"last_login_at": utcnow()}})
    await issue_session(response, user["id"], request)
    return await _user_out(user)


@router.post("/refresh", response_model=Ok)
async def refresh(request: Request, response: Response):
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise unauthorized()
    claims = decode_token(token, "refresh")
    db = get_db()
    session = await db.sessions.find_one({"jti": claims["jti"]})
    user = await db.users.find_one({"_id": oid(claims["sub"], "User")})
    if not session or not user or not user.get("is_active", True):
        clear_session_cookies(response)
        raise unauthorized("Your session ended. Sign in again")
    await db.sessions.delete_one({"jti": claims["jti"]})  # rotate
    await issue_session(response, str(user["_id"]), request)
    return Ok()


@router.post("/logout", response_model=Ok)
async def logout(request: Request, response: Response):
    token = request.cookies.get(REFRESH_COOKIE)
    if token:
        with contextlib.suppress(Exception):
            claims = decode_token(token, "refresh")
            await get_db().sessions.delete_one({"jti": claims["jti"]})
    clear_session_cookies(response)
    return Ok()


@router.get("/me", response_model=UserOut)
async def me(user: dict = Depends(current_user)):
    return await _user_out(user)


@router.post("/verify-email", response_model=UserOut, dependencies=[Depends(rate_limit("verify", 20, 600))])
async def verify_email(body: CodeIn, user: dict = Depends(current_user)):
    if not user.get("email_verified"):
        await otp.verify(user["id"], "verify_email", body.code)
        await get_db().users.update_one({"_id": user["_id"]}, {"$set": {"email_verified": True}})
        user["email_verified"] = True
    return await _user_out(user)


@router.post("/resend-code", response_model=Ok, dependencies=[Depends(rate_limit("resend", 10, 600))])
async def resend_code(user: dict = Depends(current_user)):
    if user.get("email_verified"):
        raise bad_request("Your email is already verified")
    await _send_verification_code(user)
    return Ok(message="Code sent")


@router.post("/password-reset/request", response_model=Ok, dependencies=[Depends(rate_limit("pwreset", 5, 900))])
async def password_reset_request(body: PasswordResetRequestIn):
    user = await get_db().users.find_one({"email": body.email.lower()})
    if user and user.get("is_active", True):
        with contextlib.suppress(Exception):
            code = await otp.issue(str(user["_id"]), "password_reset")
            await send_email(
                user["email"],
                f"{settings.app_name}: password reset code",
                f"Your password reset code is {code}. It expires in 10 minutes.",
            )
    # Same answer whether or not the account exists, so emails cannot be probed.
    return Ok(message="If an account exists for this email, a code has been sent")


@router.post("/password-reset/confirm", response_model=Ok, dependencies=[Depends(rate_limit("pwconfirm", 10, 900))])
async def password_reset_confirm(body: PasswordResetConfirmIn):
    validate_password_strength(body.new_password)
    user = await get_db().users.find_one({"email": body.email.lower()})
    if not user:
        raise bad_request("That code is not correct", "otp_invalid")
    await otp.verify(str(user["_id"]), "password_reset", body.code)
    await get_db().users.update_one({"_id": user["_id"]}, {"$set": {"password_hash": hash_password(body.new_password)}})
    await get_db().sessions.delete_many({"user_id": str(user["_id"])})
    return Ok(message="Password updated. Sign in with the new password")


@router.post("/change-password", response_model=Ok)
async def change_password(body: ChangePasswordIn, user: dict = Depends(current_user)):
    if not verify_password(body.current_password, user["password_hash"]):
        raise bad_request("Your current password is not correct", "wrong_password")
    validate_password_strength(body.new_password)
    await get_db().users.update_one({"_id": user["_id"]}, {"$set": {"password_hash": hash_password(body.new_password)}})
    return Ok(message="Password updated")


@router.get("/me/export")
async def export_my_data(user: dict = Depends(current_user)):
    """DPDP Act 2023: a copy of the personal data we hold about you."""
    db = get_db()
    uid = user["id"]
    profile = await profiles.get_profile(uid)
    profile_data = profiles.profile_out(profile, uid, user["role"])
    conns = [c async for c in db.connections.find({"$or": [{"requester_id": uid}, {"recipient_id": uid}]})]
    conn_ids = [str(c["_id"]) for c in conns]
    return {
        "exported_at": utcnow().isoformat(),
        "account": to_api({k: v for k, v in user.items() if k not in ("password_hash", "_id")}),
        "profile": profile_data,
        "events": to_api([e async for e in db.events.find({"organizer_id": uid})]),
        "connections": to_api(conns),
        "messages": to_api([m async for m in db.messages.find({"connection_id": {"$in": conn_ids}}).limit(5000)]),
        "meetings": to_api([m async for m in db.meetings.find({"connection_id": {"$in": conn_ids}})]),
        "notes": to_api([n async for n in db.notes.find({"author_id": uid})]),
        "contracts": to_api(
            [
                {k: v for k, v in c.items() if k not in ("parties",)}
                async for c in db.contracts.find({"$or": [{"sponsor_id": uid}, {"organizer_id": uid}]})
            ]
        ),
        "payments": to_api([p async for p in db.payments.find({"$or": [{"sponsor_id": uid}, {"organizer_id": uid}]})]),
    }


@router.post("/me/delete", response_model=Ok)
async def delete_account(body: DeleteAccountIn, response: Response, user: dict = Depends(current_user)):
    """DPDP Act 2023 right to erasure.

    Signed contracts, invoices and payment records are kept because tax and company law require it,
    so accounts with live contracts cannot be erased until those finish.
    """
    if not verify_password(body.password, user["password_hash"]):
        raise bad_request("Password is not correct", "wrong_password")
    db = get_db()
    uid = user["id"]
    live = await db.contracts.count_documents(
        {
            "$or": [{"sponsor_id": uid}, {"organizer_id": uid}],
            "status": {"$in": ["pending_review", "ready_to_sign", "partially_signed", "executed"]},
        }
    )
    if live:
        raise conflict(
            "You have active contracts. Finish or cancel them first. Signed contracts and invoices are retained as required by law",
            "active_contracts",
        )
    stamp = utcnow().strftime("%Y%m%d%H%M%S")
    await db.users.update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "email": f"deleted-{uid}@deleted.invalid",
                "full_name": "Deleted user",
                "phone": None,
                "is_active": False,
                "password_hash": "",
                "deleted_at": utcnow(),
            }
        },
    )
    await db.profiles.update_one(
        {"user_id": uid},
        {
            "$set": {
                "display_name": f"Deleted account {stamp}",
                "listed_in_directory": False,
                "brand_name": None,
                "tagline": None,
                "about": None,
                "website": None,
                "instagram": None,
                "linkedin": None,
                "logo_upload_id": None,
                "bank": None,
            }
        },
    )
    await db.events.update_many({"organizer_id": uid, "status": "published"}, {"$set": {"status": "cancelled"}})
    await db.sessions.delete_many({"user_id": uid})
    await db.notifications.delete_many({"user_id": uid})
    clear_session_cookies(response)
    return Ok(message="Your account was deleted")
