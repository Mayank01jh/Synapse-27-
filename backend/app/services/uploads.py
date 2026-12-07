import secrets
from pathlib import Path

from fastapi import UploadFile

from app.core.config import settings
from app.core.errors import bad_request
from app.core.utils import oid, utcnow
from app.db.mongo import get_db

PUBLIC_KINDS = {"logo", "event_cover", "event_brochure"}
PRIVATE_KINDS = {"verification_doc", "chat_attachment", "tds_certificate", "payment_proof"}
CONTRACT_KINDS = {"tds_certificate", "payment_proof", "contract_pdf"}
VERIFICATION_DOC_KINDS = {"pan_card", "gst_certificate", "registration_certificate", "authority_letter", "other"}


def sniff_type(head: bytes) -> tuple[str, str] | None:
    if head.startswith(b"%PDF"):
        return "application/pdf", ".pdf"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp", ".webp"
    return None


async def save_upload(
    file: UploadFile,
    owner_id: str,
    kind: str,
    doc_kind: str | None = None,
    connection_id: str | None = None,
    contract_id: str | None = None,
) -> dict:
    if kind not in PUBLIC_KINDS | PRIVATE_KINDS:
        raise bad_request("Unknown upload type")
    if kind == "verification_doc" and doc_kind not in VERIFICATION_DOC_KINDS:
        raise bad_request("Choose what this document is: PAN card, GST certificate, registration certificate, or other")
    limit = settings.max_upload_mb * 1024 * 1024
    data = bytearray()
    while chunk := await file.read(1024 * 256):
        data.extend(chunk)
        if len(data) > limit:
            raise bad_request(f"Files can be at most {settings.max_upload_mb} MB", "file_too_large")
    if not data:
        raise bad_request("The file is empty")
    sniffed = sniff_type(bytes(data[:16]))
    if not sniffed:
        raise bad_request("Upload a PDF, PNG, JPG or WebP file", "unsupported_file")
    content_type, ext = sniffed
    if kind in {"logo", "event_cover"} and not content_type.startswith("image/"):
        raise bad_request("This must be an image (PNG, JPG or WebP)")

    root = Path(settings.upload_dir)
    root.mkdir(parents=True, exist_ok=True)
    stored = f"{secrets.token_hex(16)}{ext}"
    (root / stored).write_bytes(bytes(data))

    original = Path(file.filename or "file").name[:120] or "file"
    doc = {
        "owner_id": owner_id,
        "kind": kind,
        "doc_kind": doc_kind,
        "connection_id": connection_id,
        "contract_id": contract_id,
        "filename": original,
        "content_type": content_type,
        "size": len(data),
        "stored_name": stored,
        "created_at": utcnow(),
    }
    res = await get_db().uploads.insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


async def get_upload(upload_id: str) -> dict:
    doc = await get_db().uploads.find_one({"_id": oid(upload_id, "File")})
    if not doc:
        from app.core.errors import not_found

        raise not_found("File not found")
    return doc


def file_path(doc: dict) -> Path:
    return Path(settings.upload_dir) / doc["stored_name"]
