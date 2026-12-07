import re
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Any

from bson import ObjectId
from bson.errors import InvalidId
from pydantic import AfterValidator

from app.core.errors import not_found


def utcnow() -> datetime:
    return datetime.now(UTC)


def ensure_utc(dt: datetime) -> datetime:
    """Mongo hands back naive datetimes; treat them as UTC so clients get an explicit offset."""
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


UTCDatetime = Annotated[datetime, AfterValidator(ensure_utc)]


def oid(value: Any, what: str = "Item") -> ObjectId:
    if isinstance(value, ObjectId):
        return value
    try:
        return ObjectId(str(value))
    except (InvalidId, TypeError):
        raise not_found(f"{what} not found") from None


def to_api(value: Any) -> Any:
    """Recursively turn a Mongo document into plain JSON-able data (`_id` becomes `id`)."""
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            out["id" if k == "_id" else k] = to_api(v)
        return out
    if isinstance(value, list):
        return [to_api(v) for v in value]
    if isinstance(value, ObjectId):
        return str(value)
    return value


def pair_key(a: Any, b: Any) -> str:
    x, y = sorted([str(a), str(b)])
    return f"{x}:{y}"


def regex_contains(text: str) -> dict:
    return {"$regex": re.escape(text.strip()), "$options": "i"}


def clamp_page(page: int, page_size: int, max_size: int = 50) -> tuple[int, int, int]:
    page = max(1, page)
    page_size = min(max(1, page_size), max_size)
    return page, page_size, (page - 1) * page_size


def fy_of(d: date | datetime) -> str:
    """Indian financial year label, e.g. 2026-27 for any date from 1 Apr 2026 to 31 Mar 2027."""
    start = d.year if d.month >= 4 else d.year - 1
    return f"{start}-{str(start + 1)[-2:]}"


def fy_bounds(label: str) -> tuple[datetime, datetime]:
    start_year = int(label[:4])
    return datetime(start_year, 4, 1, tzinfo=UTC), datetime(start_year + 1, 4, 1, tzinfo=UTC)


def _group_indian(n: int) -> str:
    s = str(n)
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


def inr(paise: int | Decimal) -> str:
    """Format paise as Indian rupees: 12345678 -> ₹1,23,456.78"""
    p = int(paise)
    sign = "-" if p < 0 else ""
    p = abs(p)
    return f"{sign}₹{_group_indian(p // 100)}.{p % 100:02d}"


_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
    "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
]  # fmt: skip
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _below_thousand(n: int) -> str:
    words = []
    if n >= 100:
        words.append(f"{_ONES[n // 100]} Hundred")
        n %= 100
    if n >= 20:
        words.append(_TENS[n // 10] + (f" {_ONES[n % 10]}" if n % 10 else ""))
    elif n:
        words.append(_ONES[n])
    return " ".join(words)


def rupees_in_words(paise: int) -> str:
    rupees, ps = divmod(int(paise), 100)
    if rupees == 0 and ps == 0:
        return "Rupees Zero Only"
    parts = []
    for unit, size in (("Crore", 10_000_000), ("Lakh", 100_000), ("Thousand", 1000)):
        if rupees >= size:
            parts.append(f"{_below_thousand(rupees // size)} {unit}")
            rupees %= size
    if rupees:
        parts.append(_below_thousand(rupees))
    text = "Rupees " + " ".join(parts) if parts else "Rupees Zero"
    if ps:
        text += f" and {_below_thousand(ps)} Paise"
    return text + " Only"
