"""WebSocket fan-out for chat and notifications.

Single-process: connections live in memory. If you run several API workers, put Redis pub/sub behind
`push()` so every worker can reach every socket.
"""

import logging
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("sponsorsetu.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self._sockets: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self._sockets[user_id].add(ws)

    def disconnect(self, user_id: str, ws: WebSocket) -> None:
        self._sockets[user_id].discard(ws)
        if not self._sockets[user_id]:
            self._sockets.pop(user_id, None)

    def is_online(self, user_id: str) -> bool:
        return bool(self._sockets.get(user_id))

    async def push(self, user_id: str, event: dict) -> None:
        for ws in list(self._sockets.get(user_id, ())):
            try:
                await ws.send_json(event)
            except Exception:
                self.disconnect(user_id, ws)


manager = ConnectionManager()
