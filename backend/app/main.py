import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.errors import install_error_handlers
from app.core.security import hash_password
from app.core.utils import utcnow
from app.db import mongo
from app.db.mongo import get_db
from app.routers import admin, auth, connections, contracts, events, meta, profiles, uploads
from app.services import payments

log = logging.getLogger("sponsorsetu")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


async def ensure_admin() -> None:
    if not (settings.admin_email and settings.admin_password):
        return
    db = get_db()
    email = settings.admin_email.lower()
    if await db.users.find_one({"email": email}):
        return
    await db.users.insert_one(
        {
            "email": email,
            "password_hash": hash_password(settings.admin_password),
            "role": "admin",
            "full_name": "Administrator",
            "phone": None,
            "is_active": True,
            "email_verified": True,
            "created_at": utcnow(),
        }
    )
    log.info("Created admin account %s", email)


async def _release_loop() -> None:
    while True:
        try:
            n = await payments.auto_release_due()
            if n:
                log.info("Auto-released %s installments", n)
        except Exception:
            log.exception("Auto-release failed")
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.assert_production_ready()
    await mongo.connect()
    await ensure_admin()
    task = asyncio.create_task(_release_loop())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
        await mongo.close()


def create_app(use_lifespan: bool = True) -> FastAPI:
    app = FastAPI(
        title=f"{settings.app_name} API",
        version="1.0.0",
        root_path=settings.root_path,
        lifespan=lifespan if use_lifespan else None,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_error_handlers(app)

    @app.get("/health", tags=["meta"])
    async def health():
        await get_db().command("ping")
        return {"status": "ok"}

    for r in (auth.router, profiles.router, events.router, uploads.router, connections.router, contracts.router, admin.router, admin.public_router, meta.router):
        app.include_router(r)
    return app


app = create_app()
