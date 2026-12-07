"""Small in-memory sliding-window limiter. Fine for a single API process; swap for Redis if you scale out."""

import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.config import settings
from app.core.errors import too_many

_hits: dict[str, deque[float]] = defaultdict(deque)


def reset_limits() -> None:
    _hits.clear()


def rate_limit(scope: str, times: int, seconds: int):
    async def dep(request: Request) -> None:
        if not settings.rate_limit_enabled:
            return
        ip = request.client.host if request.client else "unknown"
        key = f"{scope}:{ip}"
        now = time.monotonic()
        window = _hits[key]
        while window and now - window[0] > seconds:
            window.popleft()
        if len(window) >= times:
            raise too_many()
        window.append(now)

    return dep
