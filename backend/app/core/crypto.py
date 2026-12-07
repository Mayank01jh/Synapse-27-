"""Field-level encryption for sensitive identifiers (PAN, bank account numbers).

Encrypted values cannot be searched, so uniqueness checks use a keyed blind index.
"""

import base64
import hashlib
import hmac
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


@lru_cache
def _fernet() -> Fernet:
    key = settings.data_encryption_key
    if not key:
        # Development fallback only; production config check requires a real key.
        key = base64.urlsafe_b64encode(hashlib.sha256(f"dek:{settings.jwt_secret}".encode()).digest()).decode()
    return Fernet(key.encode())


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(token: str | None) -> str:
    if not token:
        return ""
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return ""


def blind_index(value: str) -> str:
    return hmac.new(f"bidx:{settings.jwt_secret}".encode(), value.upper().encode(), hashlib.sha256).hexdigest()


def mask_pan(pan: str) -> str:
    return f"{pan[:5]}••••{pan[-1]}" if len(pan) == 10 else ""


def mask_account(number: str) -> str:
    return f"••••{number[-4:]}" if len(number) >= 4 else ""
