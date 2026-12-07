import re
from datetime import date

from pydantic import Field, field_validator, model_validator

from app.core.utils import UTCDatetime
from app.models.constants import ENTITY_TYPES, EVENT_CATEGORIES, ORGANIZER_KINDS, STATES
from app.schemas.common import ApiModel
from app.services import identity

URL_RE = re.compile(r"^https?://[^\s]{3,300}$")


def _clean_url(v: str | None) -> str | None:
    if not v:
        return None
    v = v.strip()
    if not URL_RE.match(v):
        raise ValueError("Enter a full web address starting with http:// or https://")
    return v


class BankDetailsIn(ApiModel):
    account_name: str = Field(min_length=2, max_length=120)
    account_number: str = Field(min_length=9, max_length=18, pattern=r"^\d+$")
    ifsc: str
    bank_name: str = Field(min_length=2, max_length=80)

    @field_validator("ifsc")
    @classmethod
    def _ifsc(cls, v: str) -> str:
        v = identity.normalize(v)
        if not identity.is_valid_ifsc(v):
            raise ValueError("Enter a valid IFSC code, for example HDFC0001234")
        return v


class LowerTdsIn(ApiModel):
    certificate_no: str = Field(min_length=3, max_length=40)
    rate_percent: float = Field(ge=0, le=2)
    valid_till: date


class ProfileIn(ApiModel):
    display_name: str = Field(min_length=2, max_length=150, description="Legal name of the entity that signs and is paid")
    brand_name: str | None = Field(default=None, max_length=100)
    entity_type: str
    tagline: str | None = Field(default=None, max_length=140)
    about: str | None = Field(default=None, max_length=2000)
    website: str | None = None
    city: str = Field(min_length=2, max_length=80)
    state: str
    address: str = Field(min_length=5, max_length=300)
    pan: str
    gstin: str | None = None
    signatory_name: str = Field(min_length=2, max_length=100)
    signatory_designation: str = Field(min_length=2, max_length=100)
    logo_upload_id: str | None = None
    instagram: str | None = Field(default=None, max_length=100)
    linkedin: str | None = Field(default=None, max_length=200)
    listed_in_directory: bool = True

    # sponsor
    sectors: list[str] = Field(default_factory=list, max_length=6)
    interests: list[str] = Field(default_factory=list, max_length=8)
    budget_min_paise: int | None = Field(default=None, ge=0)
    budget_max_paise: int | None = Field(default=None, ge=0)
    show_budget: bool = False
    tax_audit_applicable: bool = False

    # organizer
    organizer_kind: str | None = None
    track_record: str | None = Field(default=None, max_length=2000)
    audience_reach: int | None = Field(default=None, ge=0, le=100_000_000)
    bank: BankDetailsIn | None = None
    lower_tds: LowerTdsIn | None = None

    @field_validator("entity_type")
    @classmethod
    def _entity(cls, v: str) -> str:
        if v not in ENTITY_TYPES:
            raise ValueError("Choose a valid entity type")
        return v

    @field_validator("state")
    @classmethod
    def _state(cls, v: str) -> str:
        if v not in STATES:
            raise ValueError("Choose a valid state")
        return v

    @field_validator("pan")
    @classmethod
    def _pan(cls, v: str) -> str:
        v = identity.normalize(v)
        if not identity.is_valid_pan(v):
            raise ValueError("Enter a valid 10-character PAN, for example ABCDE1234F")
        return v

    @field_validator("gstin")
    @classmethod
    def _gstin(cls, v: str | None) -> str | None:
        v = identity.normalize(v)
        if not v:
            return None
        if not identity.is_valid_gstin(v):
            raise ValueError("This GSTIN is not valid. Check each character")
        return v

    @field_validator("website", "linkedin")
    @classmethod
    def _urls(cls, v: str | None) -> str | None:
        return _clean_url(v)

    @field_validator("organizer_kind")
    @classmethod
    def _kind(cls, v: str | None) -> str | None:
        if v and v not in ORGANIZER_KINDS:
            raise ValueError("Choose a valid organiser type")
        return v

    @field_validator("interests")
    @classmethod
    def _interests(cls, v: list[str]) -> list[str]:
        bad = [i for i in v if i not in EVENT_CATEGORIES]
        if bad:
            raise ValueError(f"Unknown interest: {bad[0]}")
        return v

    @model_validator(mode="after")
    def _cross(self) -> "ProfileIn":
        if self.gstin:
            if not identity.gstin_matches_pan(self.gstin, self.pan):
                raise ValueError("The GSTIN does not belong to this PAN (characters 3 to 12 of a GSTIN are the PAN)")
            if self.gstin[:2] != self.state:
                raise ValueError("The GSTIN state code does not match the state you selected")
        if self.budget_min_paise and self.budget_max_paise and self.budget_min_paise > self.budget_max_paise:
            raise ValueError("Minimum budget cannot be higher than maximum budget")
        return self


class VerificationDocOut(ApiModel):
    id: str
    kind: str
    filename: str
    uploaded_at: UTCDatetime


class VerificationOut(ApiModel):
    status: str = "unverified"
    submitted_at: UTCDatetime | None = None
    reviewed_at: UTCDatetime | None = None
    reason: str | None = None
    documents: list[VerificationDocOut] = []
    checks: dict[str, bool] = {}


class VerificationSubmitIn(ApiModel):
    document_ids: list[str] = Field(min_length=1, max_length=8)


class ProfileOut(ApiModel):
    user_id: str
    kind: str
    display_name: str = ""
    brand_name: str | None = None
    entity_type: str = ""
    tagline: str | None = None
    about: str | None = None
    website: str | None = None
    city: str = ""
    state: str = ""
    address: str = ""
    pan_masked: str = ""
    gstin: str | None = None
    signatory_name: str = ""
    signatory_designation: str = ""
    logo_upload_id: str | None = None
    instagram: str | None = None
    linkedin: str | None = None
    listed_in_directory: bool = True
    sectors: list[str] = []
    interests: list[str] = []
    budget_min_paise: int | None = None
    budget_max_paise: int | None = None
    show_budget: bool = False
    tax_audit_applicable: bool = False
    organizer_kind: str | None = None
    track_record: str | None = None
    audience_reach: int | None = None
    bank_masked: dict | None = None
    lower_tds: dict | None = None
    verification: VerificationOut = VerificationOut()
    complete: bool = False
    missing: list[str] = []
    updated_at: UTCDatetime | None = None


class PublicProfileOut(ApiModel):
    user_id: str
    kind: str
    display_name: str
    brand_name: str | None = None
    entity_type: str
    entity_label: str = ""
    tagline: str | None = None
    about: str | None = None
    website: str | None = None
    city: str = ""
    state: str = ""
    state_name: str = ""
    logo_upload_id: str | None = None
    instagram: str | None = None
    linkedin: str | None = None
    sectors: list[str] = []
    interests: list[str] = []
    budget_min_paise: int | None = None
    budget_max_paise: int | None = None
    organizer_kind: str | None = None
    track_record: str | None = None
    audience_reach: int | None = None
    verified: bool = False
    events_count: int = 0
    rating_avg: float | None = None
    rating_count: int = 0
    completed_deals: int = 0
    member_since: UTCDatetime | None = None
    connection_status: str | None = None
    connection_id: str | None = None
