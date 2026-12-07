from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.core.config import settings

_client: AsyncIOMotorClient | None = None
_db: AsyncIOMotorDatabase | None = None


def get_db() -> AsyncIOMotorDatabase:
    if _db is None:
        raise RuntimeError("Database is not connected")
    return _db


def set_db(db: AsyncIOMotorDatabase | None) -> None:
    """Used by tests to inject an in-memory database."""
    global _db
    _db = db


async def connect() -> None:
    global _client, _db
    _client = AsyncIOMotorClient(settings.mongo_url, tz_aware=True, serverSelectionTimeoutMS=5000)
    _db = _client[settings.mongo_db]
    await ensure_indexes(_db)


async def close() -> None:
    global _client, _db
    if _client:
        _client.close()
    _client, _db = None, None


async def ensure_indexes(db: AsyncIOMotorDatabase) -> None:
    await db.users.create_index("email", unique=True)
    await db.profiles.create_index("user_id", unique=True)
    await db.profiles.create_index("pan_hash", unique=True, sparse=True)
    await db.profiles.create_index([("kind", 1), ("verification.status", 1)])
    await db.events.create_index([("status", 1), ("start_date", 1)])
    await db.events.create_index("organizer_id")
    await db.connections.create_index("pair", unique=True)
    await db.connections.create_index("requester_id")
    await db.connections.create_index("recipient_id")
    await db.messages.create_index([("connection_id", 1), ("created_at", -1)])
    await db.meetings.create_index([("connection_id", 1), ("starts_at", 1)])
    await db.notes.create_index([("connection_id", 1), ("meeting_id", 1)])
    await db.contracts.create_index("connection_id")
    await db.contracts.create_index("sponsor_id")
    await db.contracts.create_index("organizer_id")
    await db.payments.create_index("contract_id")
    await db.payments.create_index("provider_order_id", sparse=True)
    await db.notifications.create_index([("user_id", 1), ("created_at", -1)])
    await db.saved_events.create_index([("user_id", 1), ("event_id", 1)], unique=True)
    await db.invoices.create_index([("organizer_id", 1), ("number", 1)], unique=True)
    await db.invoices.create_index("contract_id")
    await db.counters.create_index("key", unique=True)
    await db.reviews.create_index([("contract_id", 1), ("reviewer_id", 1)], unique=True)
    await db.reviews.create_index("subject_id")
    await db.reports.create_index("created_at")
    await db.audit_logs.create_index([("entity", 1), ("entity_id", 1), ("at", -1)])
    await db.uploads.create_index("owner_id")
    await db.sessions.create_index("jti", unique=True)
    await db.sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.otps.create_index("expires_at", expireAfterSeconds=0)
