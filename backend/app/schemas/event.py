from datetime import date

from pydantic import Field, field_validator, model_validator

from app.core.utils import UTCDatetime
from app.models.constants import EVENT_CATEGORIES, STATES
from app.schemas.common import ApiModel

MIN_TIER_PAISE = 100_000  # Rs 1,000


class TierIn(ApiModel):
    id: str | None = None
    name: str = Field(min_length=2, max_length=60)
    amount_paise: int = Field(ge=MIN_TIER_PAISE, le=100_000_000_000)
    slots: int = Field(default=1, ge=1, le=50)
    benefits: list[str] = Field(default_factory=list, max_length=12)

    @field_validator("benefits")
    @classmethod
    def _benefits(cls, v: list[str]) -> list[str]:
        cleaned = [b.strip() for b in v if b and b.strip()]
        if any(len(b) > 200 for b in cleaned):
            raise ValueError("Each benefit can be at most 200 characters")
        return cleaned


class EventIn(ApiModel):
    title: str = Field(min_length=4, max_length=120)
    tagline: str | None = Field(default=None, max_length=140)
    description: str = Field(min_length=20, max_length=5000)
    category: str
    format: str = "in_person"
    start_date: date
    end_date: date
    venue: str = Field(min_length=2, max_length=160)
    city: str = Field(min_length=2, max_length=80)
    state: str
    expected_footfall: int = Field(ge=1, le=10_000_000)
    audience: str | None = Field(default=None, max_length=600)
    past_editions: str | None = Field(default=None, max_length=1500)
    online_reach: int | None = Field(default=None, ge=0, le=1_000_000_000)
    goal_paise: int = Field(ge=MIN_TIER_PAISE, le=100_000_000_000)
    tiers: list[TierIn] = Field(default_factory=list, max_length=8)
    cover_upload_id: str | None = None
    brochure_upload_id: str | None = None
    sponsorship_deadline: date | None = None
    tags: list[str] = Field(default_factory=list, max_length=8)
    website: str | None = Field(default=None, max_length=300)

    @field_validator("category")
    @classmethod
    def _category(cls, v: str) -> str:
        if v not in EVENT_CATEGORIES:
            raise ValueError("Choose a valid category")
        return v

    @field_validator("format")
    @classmethod
    def _format(cls, v: str) -> str:
        if v not in ("in_person", "online", "hybrid"):
            raise ValueError("Choose in person, online or hybrid")
        return v

    @field_validator("state")
    @classmethod
    def _state(cls, v: str) -> str:
        if v not in STATES:
            raise ValueError("Choose a valid state")
        return v

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str]) -> list[str]:
        return [t.strip().lower()[:30] for t in v if t and t.strip()]

    @model_validator(mode="after")
    def _dates(self) -> "EventIn":
        if self.end_date < self.start_date:
            raise ValueError("The end date cannot be before the start date")
        if self.sponsorship_deadline and self.sponsorship_deadline > self.end_date:
            raise ValueError("The sponsorship deadline must be on or before the event ends")
        return self


class OrganizerBrief(ApiModel):
    user_id: str
    name: str
    brand_name: str | None = None
    verified: bool = False
    city: str = ""
    logo_upload_id: str | None = None
    entity_type: str = ""


class TierOut(ApiModel):
    id: str
    name: str
    amount_paise: int
    slots: int
    slots_taken: int = 0
    slots_left: int = 0
    benefits: list[str] = []


class EventOut(ApiModel):
    id: str
    organizer_id: str
    organizer: OrganizerBrief | None = None
    title: str
    tagline: str | None = None
    description: str
    category: str
    format: str
    start_date: str
    end_date: str
    venue: str
    city: str
    state: str
    expected_footfall: int
    audience: str | None = None
    past_editions: str | None = None
    online_reach: int | None = None
    goal_paise: int
    raised_paise: int = 0
    sponsors_count: int = 0
    tiers: list[TierOut] = []
    cover_upload_id: str | None = None
    brochure_upload_id: str | None = None
    sponsorship_deadline: str | None = None
    tags: list[str] = []
    website: str | None = None
    status: str
    saved: bool = False
    views: int = 0
    created_at: UTCDatetime
    updated_at: UTCDatetime
