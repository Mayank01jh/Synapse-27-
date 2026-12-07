from pydantic import Field

from app.core.utils import UTCDatetime
from app.schemas.common import ApiModel


class PartyBrief(ApiModel):
    user_id: str
    name: str
    brand_name: str | None = None
    kind: str = ""
    entity_type: str = ""
    entity_label: str = ""
    city: str = ""
    logo_upload_id: str | None = None
    verified: bool = False


class ConnectionIn(ApiModel):
    recipient_id: str
    message: str = Field(min_length=10, max_length=1000, description="Why you want to connect")
    event_id: str | None = None


class EventRef(ApiModel):
    id: str
    title: str


class ConnectionOut(ApiModel):
    id: str
    status: str
    direction: str  # incoming | outgoing
    requester_id: str
    recipient_id: str
    message: str
    event: EventRef | None = None
    other: PartyBrief
    created_at: UTCDatetime
    responded_at: UTCDatetime | None = None
    last_message_at: UTCDatetime | None = None
    last_message_preview: str | None = None
    unread_count: int = 0
    blocked_by_me: bool = False


class MessageIn(ApiModel):
    body: str = Field(default="", max_length=4000)
    attachment_id: str | None = None


class MessageOut(ApiModel):
    id: str
    connection_id: str
    sender_id: str
    body: str
    attachment: dict | None = None
    created_at: UTCDatetime
    read_at: UTCDatetime | None = None


class MeetingIn(ApiModel):
    title: str = Field(min_length=3, max_length=120)
    agenda: str | None = Field(default=None, max_length=1500)
    starts_at: UTCDatetime
    duration_min: int = Field(default=30, ge=10, le=240)
    mode: str = "video"
    location: str | None = Field(default=None, max_length=300)
    contract_id: str | None = None


class MeetingOut(ApiModel):
    id: str
    connection_id: str
    title: str
    agenda: str | None = None
    starts_at: UTCDatetime
    ends_at: UTCDatetime
    duration_min: int
    mode: str
    location: str | None = None
    link: str | None = None
    status: str
    proposed_by: str
    other: PartyBrief | None = None
    created_at: UTCDatetime


class NoteIn(ApiModel):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=8000)
    visibility: str = Field(default="private", pattern="^(private|shared)$")
    meeting_id: str | None = None


class NoteOut(ApiModel):
    id: str
    connection_id: str
    meeting_id: str | None = None
    author_id: str
    mine: bool
    title: str
    body: str
    visibility: str
    created_at: UTCDatetime
    updated_at: UTCDatetime
