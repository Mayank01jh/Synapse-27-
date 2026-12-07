from decimal import Decimal
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "SponsorSetu"
    env: str = "development"
    root_path: str = ""
    frontend_url: str = "http://localhost:3000"
    cors_origins: str = "http://localhost:3000"

    mongo_url: str = "mongodb://localhost:27017"
    mongo_db: str = "sponsorsetu"

    jwt_secret: str = "change-me-in-production"
    data_encryption_key: str = ""
    cookie_secure: bool = False
    rate_limit_enabled: bool = True
    access_token_minutes: int = 30
    refresh_token_days: int = 14

    admin_email: str = ""
    admin_password: str = ""

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "SponsorSetu <no-reply@example.com>"

    payment_provider: str = "mock"  # offline_only | mock | razorpay
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    jitsi_base_url: str = "https://meet.jit.si"

    upload_dir: str = "./uploads"
    max_upload_mb: int = 5

    # Platform commercials (escrow modes only; offline_only never touches the money so no fee is taken)
    platform_fee_percent: Decimal = Decimal("0")
    platform_fee_gst_percent: Decimal = Decimal("18")
    auto_release_days: int = 7  # held money is released this many days after the event ends unless disputed

    # Statutory contacts shown in the app (IT Rules 2021 grievance officer, DPDP Act)
    grievance_officer_name: str = ""
    grievance_officer_email: str = ""
    company_legal_name: str = "SponsorSetu"

    gst_rate_percent: Decimal = Decimal("18")
    sponsorship_sac: str = "998397"
    tds_rate_individual_percent: Decimal = Decimal("1")
    tds_rate_other_percent: Decimal = Decimal("2")
    tds_threshold_single_rupees: int = 30000
    tds_threshold_annual_rupees: int = 100000

    @property
    def is_production(self) -> bool:
        return self.env.lower() == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    def assert_production_ready(self) -> None:
        if not self.is_production:
            return
        problems = []
        if self.jwt_secret in ("", "change-me-in-production") or len(self.jwt_secret) < 32:
            problems.append("JWT_SECRET must be a random string of at least 32 characters")
        if not self.data_encryption_key:
            problems.append("DATA_ENCRYPTION_KEY is required (Fernet key)")
        if not self.cookie_secure:
            problems.append("COOKIE_SECURE must be true behind HTTPS")
        if self.payment_provider == "mock":
            problems.append("PAYMENT_PROVIDER=mock is not allowed in production")
        if self.payment_provider == "razorpay" and not (
            self.razorpay_key_id and self.razorpay_key_secret and self.razorpay_webhook_secret
        ):
            problems.append("Razorpay key id, key secret and webhook secret are required")
        if problems:
            raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
