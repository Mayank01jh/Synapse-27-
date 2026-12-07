import re
from typing import Literal

from pydantic import EmailStr, Field, field_validator

from app.core.utils import UTCDatetime
from app.schemas.common import ApiModel

PHONE_RE = re.compile(r"^[6-9]\d{9}$")


def normalize_phone(value: str) -> str:
    digits = re.sub(r"[\s\-()]", "", value)
    digits = digits.removeprefix("+91").removeprefix("91") if len(digits) > 10 else digits
    if not PHONE_RE.match(digits):
        raise ValueError("Enter a valid 10-digit Indian mobile number")
    return digits


class RegisterIn(ApiModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=100)
    role: Literal["sponsor", "organizer"]
    phone: str | None = None
    accept_terms: bool

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v else None

    @field_validator("accept_terms")
    @classmethod
    def _terms(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Accept the Terms and Privacy Policy to create an account")
        return v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return v.lower()


class LoginIn(ApiModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return v.lower()


class CodeIn(ApiModel):
    code: str = Field(pattern=r"^\d{6}$")


class PasswordResetRequestIn(ApiModel):
    email: EmailStr


class PasswordResetConfirmIn(ApiModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)


class ChangePasswordIn(ApiModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountIn(ApiModel):
    password: str


class UserOut(ApiModel):
    id: str
    email: str
    full_name: str
    role: str
    phone: str | None = None
    email_verified: bool
    created_at: UTCDatetime
    profile_complete: bool = False
    verification_status: str = "unverified"
