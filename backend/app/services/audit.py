from pymongo import ReturnDocument

from app.core.utils import utcnow
from app.db.mongo import get_db


async def audit(actor_id: str | None, action: str, entity: str, entity_id: str, **meta) -> None:
    """Append-only trail of consequential actions (signing, payments, verification, admin changes)."""
    await get_db().audit_logs.insert_one(
        {"actor_id": actor_id, "action": action, "entity": entity, "entity_id": str(entity_id), "meta": meta, "at": utcnow()}
    )


async def next_sequence(key: str) -> int:
    doc = await get_db().counters.find_one_and_update(
        {"key": key}, {"$inc": {"value": 1}}, upsert=True, return_document=ReturnDocument.AFTER
    )
    return int(doc["value"])
