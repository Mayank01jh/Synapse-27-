from datetime import date

from pydantic import Field, field_validator, model_validator

from app.core.utils import UTCDatetime
from app.models.constants import CANCELLATION_POLICIES, STAMP_BORNE_BY
from app.schemas.common import ApiModel

MIN_AMOUNT_PAISE = 100_000  # Rs 1,000


class InstallmentIn(ApiModel):
    label: str = Field(min_length=2, max_length=60)
    percent: int = Field(ge=1, le=100)
    due_type: str = "on_signing"
    due_date: date | None = None

    @field_validator("due_type")
    @classmethod
    def _due(cls, v: str) -> str:
        if v not in ("on_signing", "date"):
            raise ValueError("Choose on signing or a fixed date")
        return v

    @model_validator(mode="after")
    def _date(self) -> "InstallmentIn":
        if self.due_type == "date" and not self.due_date:
            raise ValueError("Pick a due date")
        return self


class TermsIn(ApiModel):
    title: str | None = Field(default=None, max_length=140)
    event_id: str | None = None
    tier_id: str | None = None
    event_title: str | None = Field(default=None, max_length=140, description="Required when no listed event is chosen")
    event_start: date | None = None
    event_end: date | None = None
    venue: str | None = Field(default=None, max_length=200)
    amount_paise: int = Field(ge=MIN_AMOUNT_PAISE, le=100_000_000_000, description="Sponsorship value excluding GST")
    sponsor_benefits: list[str] = Field(min_length=1, max_length=15)
    organizer_deliverables: list[str] = Field(min_length=1, max_length=15)
    installments: list[InstallmentIn] = Field(
        default_factory=lambda: [InstallmentIn(label="Full payment", percent=100)], min_length=1, max_length=6
    )
    cancellation_policy: str = "standard"
    stamp_borne_by: str = "organizer"
    jurisdiction_city: str = Field(min_length=2, max_length=80)
    special_terms: str | None = Field(default=None, max_length=2000)

    @field_validator("sponsor_benefits", "organizer_deliverables")
    @classmethod
    def _lists(cls, v: list[str]) -> list[str]:
        cleaned = [x.strip() for x in v if x and x.strip()]
        if not cleaned:
            raise ValueError("Add at least one item")
        if any(len(x) > 300 for x in cleaned):
            raise ValueError("Each item can be at most 300 characters")
        return cleaned

    @field_validator("cancellation_policy")
    @classmethod
    def _policy(cls, v: str) -> str:
        if v not in CANCELLATION_POLICIES:
            raise ValueError("Choose a valid cancellation policy")
        return v

    @field_validator("stamp_borne_by")
    @classmethod
    def _stamp(cls, v: str) -> str:
        if v not in STAMP_BORNE_BY:
            raise ValueError("Choose who bears the stamp duty")
        return v

    @model_validator(mode="after")
    def _cross(self) -> "TermsIn":
        if sum(i.percent for i in self.installments) != 100:
            raise ValueError("Installment percentages must add up to 100")
        if self.installments[0].due_type != "on_signing" and len(self.installments) == 1:
            pass
        if not self.event_id and not self.event_title:
            raise ValueError("Choose a listed event or describe what is being sponsored")
        if self.event_start and self.event_end and self.event_end < self.event_start:
            raise ValueError("The event end date cannot be before the start date")
        return self


class ContractCreateIn(TermsIn):
    connection_id: str


class SignRequestOut(ApiModel):
    sent_to: str
    expires_in_minutes: int = 10


class SignIn(ApiModel):
    code: str = Field(pattern=r"^\d{6}$")
    typed_name: str = Field(min_length=2, max_length=100)
    declaration: bool

    @field_validator("declaration")
    @classmethod
    def _decl(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Confirm the declaration to sign")
        return v


class StampIn(ApiModel):
    certificate_no: str = Field(min_length=4, max_length=40)
    state: str = Field(min_length=2, max_length=60)
    amount_paise: int = Field(ge=0, le=100_000_000_00)


class ReasonIn(ApiModel):
    reason: str = Field(min_length=5, max_length=1000)


class ReviewIn(ApiModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


class ContractOut(ApiModel):
    id: str
    number: str
    connection_id: str
    event_id: str | None = None
    tier_id: str | None = None
    sponsor_id: str
    organizer_id: str
    created_by: str
    status: str
    revision: int
    my_role: str
    awaiting_me: bool = False
    terms: dict
    parties: dict
    tax: dict
    agreed_by: list[str] = []
    content_hash: str | None = None
    signatures: dict
    installments: list[dict] = []
    stamp: dict | None = None
    escrow: dict = {}
    cancellation: dict | None = None
    executed_at: UTCDatetime | None = None
    pdf_sha256: str | None = None
    history: list[dict] = []
    reviewed_by_me: bool = False
    created_at: UTCDatetime
    updated_at: UTCDatetime
