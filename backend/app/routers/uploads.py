from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse

from app.core.errors import forbidden, not_found
from app.core.security import optional_user, verified_email_user
from app.core.utils import pair_key
from app.db.mongo import get_db
from app.schemas.common import ApiModel
from app.services import uploads as svc

router = APIRouter(tags=["uploads"])


class UploadOut(ApiModel):
    id: str
    kind: str
    doc_kind: str | None = None
    filename: str
    content_type: str
    size: int


@router.post("/uploads", response_model=UploadOut, status_code=201)
async def upload_file(
    file: Annotated[UploadFile, File()],
    kind: Annotated[str, Form()],
    doc_kind: Annotated[str | None, Form()] = None,
    connection_id: Annotated[str | None, Form()] = None,
    contract_id: Annotated[str | None, Form()] = None,
    user: dict = Depends(verified_email_user),
):
    if kind == "chat_attachment":
        await _require_connection_member(connection_id, user["id"])
    if kind in ("tds_certificate", "payment_proof"):
        if not contract_id:
            raise forbidden("A contract is required for this upload")
        await _require_contract_member(contract_id, user["id"])
    doc = await svc.save_upload(file, user["id"], kind, doc_kind, connection_id, contract_id)
    return {
        "id": str(doc["_id"]),
        "kind": doc["kind"],
        "doc_kind": doc.get("doc_kind"),
        "filename": doc["filename"],
        "content_type": doc["content_type"],
        "size": doc["size"],
    }


async def _require_connection_member(connection_id: str | None, user_id: str) -> dict:
    from app.core.utils import oid

    if not connection_id:
        raise forbidden("A conversation is required for chat attachments")
    conn = await get_db().connections.find_one({"_id": oid(connection_id, "Conversation"), "status": "accepted"})
    if not conn or user_id not in (conn["requester_id"], conn["recipient_id"]):
        raise forbidden("You are not part of this conversation")
    return conn


async def _require_contract_member(contract_id: str, user_id: str) -> dict:
    from app.core.utils import oid

    c = await get_db().contracts.find_one({"_id": oid(contract_id, "Contract")})
    if not c or user_id not in (c["sponsor_id"], c["organizer_id"]):
        raise forbidden("You are not part of this contract")
    return c


@router.get("/uploads/{upload_id}")
async def download(upload_id: str, user: dict | None = Depends(optional_user)):
    doc = await svc.get_upload(upload_id)
    path = svc.file_path(doc)
    if not path.exists():
        raise not_found("File not found")
    if doc["kind"] not in svc.PUBLIC_KINDS:
        if not user:
            raise forbidden("Sign in to view this file")
        allowed = user["role"] == "admin" and doc["kind"] == "verification_doc"
        allowed = allowed or doc["owner_id"] == user["id"]
        if doc["kind"] == "chat_attachment" and doc.get("connection_id"):
            conn = await get_db().connections.find_one({"pair": pair_key(*_pair_from_conn(user["id"], doc))})
            allowed = allowed or bool(conn and conn["status"] == "accepted" and str(conn["_id"]) == doc["connection_id"])
        if doc["kind"] in svc.CONTRACT_KINDS and doc.get("contract_id"):
            from app.core.utils import oid

            c = await get_db().contracts.find_one({"_id": oid(doc["contract_id"], "Contract")})
            allowed = allowed or user["role"] == "admin" or bool(c and user["id"] in (c["sponsor_id"], c["organizer_id"]))
        if not allowed:
            raise forbidden("You do not have access to this file")
    headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300"}
    if doc["kind"] in svc.PUBLIC_KINDS:
        headers["Cache-Control"] = "public, max-age=3600"
    return FileResponse(
        path,
        media_type=doc["content_type"],
        filename=doc["filename"],
        content_disposition_type="inline",
        headers=headers,
    )


def _pair_from_conn(user_id: str, doc: dict) -> tuple[str, str]:
    # Chat attachments are only readable by the two people in the conversation; the uploader is one of them.
    return user_id, doc["owner_id"]
