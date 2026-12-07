import re
from decimal import Decimal

import httpx
import pytest
import pytest_asyncio
from mongomock_motor import AsyncMongoMockClient

from app.core import ratelimit
from app.core.config import settings
from app.core.security import hash_password
from app.core.utils import utcnow
from app.db import mongo
from app.main import create_app
from app.services.mailer import OUTBOX


@pytest_asyncio.fixture
async def db(tmp_path, monkeypatch):
    client = AsyncMongoMockClient()
    database = client["sponsorsetu_test"]
    mongo.set_db(database)
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    monkeypatch.setattr(settings, "payment_provider", "mock")
    monkeypatch.setattr(settings, "platform_fee_percent", Decimal("0"))
    ratelimit.reset_limits()
    OUTBOX.clear()
    yield database
    mongo.set_db(None)


@pytest.fixture
def app(db):
    return create_app(use_lifespan=False)


class Api:
    def __init__(self, app, name: str):
        self.name = name
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.user: dict = {}

    async def call(self, method: str, url: str, expect: int | None = None, **kw):
        r = await self.client.request(method, url, **kw)
        if expect is not None:
            assert r.status_code == expect, f"{method} {url} -> {r.status_code}: {r.text[:400]}"
        return r

    async def get(self, url, expect=200, **kw):
        r = await self.call("GET", url, expect, **kw)
        return r.json() if expect else r

    async def post(self, url, json=None, expect=200, **kw):
        r = await self.call("POST", url, expect, json=json, **kw)
        return r.json() if r.headers.get("content-type", "").startswith("application/json") else r

    async def put(self, url, json=None, expect=200):
        return (await self.call("PUT", url, expect, json=json)).json()

    async def aclose(self):
        await self.client.aclose()


def last_code(email: str) -> str:
    for mail in reversed(OUTBOX):
        if mail["to"] == email:
            found = re.findall(r"(?<![\d-])(\d{6})(?![\d-])", mail["body"])
            if found:
                return found[-1]
    raise AssertionError(f"no code mailed to {email}")


@pytest_asyncio.fixture
async def make_user(app):
    made: list[Api] = []

    async def _make(name: str, role: str) -> Api:
        api = Api(app, name)
        email = f"{name}@example.com"
        user = await api.post(
            "/auth/register",
            {"email": email, "password": "Passw0rd!x", "full_name": name.title() + " Person", "role": role, "phone": "9876543210", "accept_terms": True},
            expect=201,
        )
        await api.post("/auth/verify-email", {"code": last_code(email)})
        api.user = user
        made.append(api)
        return api

    yield _make
    for a in made:
        await a.aclose()


@pytest_asyncio.fixture
async def admin_api(app, db):
    await db.users.insert_one(
        {"email": "admin@example.com", "password_hash": hash_password("AdminPass123"), "role": "admin", "full_name": "Admin", "is_active": True, "email_verified": True, "created_at": utcnow()}
    )
    api = Api(app, "admin")
    api.user = await api.post("/auth/login", {"email": "admin@example.com", "password": "AdminPass123"})
    yield api
    await api.aclose()
