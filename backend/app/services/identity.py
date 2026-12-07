"""Format and checksum validation for Indian tax identifiers.

These checks catch typos and obviously fake numbers. They do not prove that a PAN or GSTIN is
active or belongs to the person who typed it; that needs a government or licensed KYC API, which
is why final verification stays with an admin review of uploaded documents.
"""

import re

from app.models.constants import PAN_TYPE_HINT, STATES

PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
IFSC_RE = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
_GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def normalize(value: str | None) -> str:
    return re.sub(r"\s+", "", value or "").upper()


def is_valid_pan(pan: str) -> bool:
    return bool(PAN_RE.match(pan))


def gstin_checksum_char(first14: str) -> str:
    total = 0
    for i, ch in enumerate(first14):
        product = _GST_CHARS.index(ch) * (1 if i % 2 == 0 else 2)
        total += product // 36 + product % 36
    return _GST_CHARS[(36 - total % 36) % 36]


def is_valid_gstin(gstin: str) -> bool:
    if not GSTIN_RE.match(gstin):
        return False
    if gstin[:2] not in STATES:
        return False
    return gstin_checksum_char(gstin[:14]) == gstin[14]


def gstin_matches_pan(gstin: str, pan: str) -> bool:
    return len(gstin) == 15 and gstin[2:12] == pan


def is_valid_ifsc(ifsc: str) -> bool:
    return bool(IFSC_RE.match(ifsc))


def pan_matches_entity(pan: str, entity_type: str) -> bool:
    allowed = PAN_TYPE_HINT.get(entity_type)
    return True if allowed is None else pan[3] in allowed


def state_from_gstin(gstin: str) -> str:
    return gstin[:2] if gstin and gstin[:2] in STATES else ""


def run_checks(pan: str, gstin: str, entity_type: str) -> dict:
    checks = {
        "pan_format": is_valid_pan(pan) if pan else False,
        "pan_matches_entity_type": pan_matches_entity(pan, entity_type) if is_valid_pan(pan) else False,
    }
    if gstin:
        checks["gstin_valid"] = is_valid_gstin(gstin)
        checks["gstin_matches_pan"] = gstin_matches_pan(gstin, pan)
    return checks
