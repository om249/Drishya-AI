import re
from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from email_validator import EmailNotValidError, validate_email
from pydantic import Field, PostgresDsn, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_RESUME_ROOT = Path(__file__).resolve().parents[2] / "private_uploads" / "resumes"


class Settings(BaseSettings):
    """Load secrets from the process environment or the development env file."""

    app_environment: Literal["development", "staging", "production"] = "development"
    app_version: str = Field(default="0.11.0", pattern=r"^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$")
    database_url: PostgresDsn
    secret_key: SecretStr
    allowed_hosts: str = ""
    frontend_origins: str = ""
    staging_invited_emails: SecretStr = SecretStr("")
    production_prelaunch_emails: SecretStr = SecretStr("")
    public_registration_enabled: bool = False
    upload_root: Path = DEFAULT_RESUME_ROOT
    db_pool_size: int = Field(default=4, ge=1, le=32)
    db_max_overflow: int = Field(default=2, ge=0, le=16)
    db_pool_timeout: int = Field(default=5, ge=1, le=30)
    db_connect_timeout: int = Field(default=5, ge=1, le=30)
    sync_thread_limit: int = Field(default=40, ge=1, le=100)
    document_max_concurrency: int = Field(default=0, ge=0, le=32)
    resume_upload_limit: int = Field(default=50, ge=1, le=400)
    resume_version_limit: int = Field(default=30, ge=5, le=100)
    access_token_expire_minutes: int = Field(default=1440, ge=5, le=1440)

    gemini_model: str | None = None
    gemini_api_key: str | None = None
    groq_api_key: str | None = None
    groq_model: str | None = None
    openrouter_api_key: str | None = None
    openrouter_model: str | None = None
    ai_max_concurrency: int = Field(default=2, ge=1, le=16)
    ai_requests_per_minute: int = Field(default=12, ge=1, le=120)

    smtp_host: str | None = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None

    nova_voice_enabled: bool = True
    nova_video_enabled: bool = True
    nova_recording_enabled: bool = True
    resume_builder_enabled: bool = True
    resume_export_enabled: bool = True
    institution_registration_enabled: bool = True
    coding_arena_enabled: bool = True
    ai_recommendations_enabled: bool = True
    beta_features_enabled: bool = False
    maintenance_mode: bool = False
    maintenance_message: str = Field(default="Scheduled maintenance is in progress.", max_length=240)

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False,
        extra="ignore", hide_input_in_errors=True,
    )

    @property
    def deployed(self) -> bool:
        return self.app_environment != "development"

    @property
    def hosts(self) -> list[str]:
        return [host.strip().lower() for host in self.allowed_hosts.split(",") if host.strip()]

    @property
    def origins(self) -> list[str]:
        origins = [origin.strip().rstrip("/") for origin in self.frontend_origins.split(",") if origin.strip()]
        if origins or self.deployed:
            return origins
        return ["http://localhost:5173", "http://127.0.0.1:5173"]

    @staticmethod
    def parse_email_list(value: SecretStr) -> frozenset[str]:
        return frozenset(
            validate_email(email.strip(), check_deliverability=False).normalized.lower()
            for email in value.get_secret_value().split(",") if email.strip()
        )

    @property
    def invited_emails(self) -> frozenset[str]:
        return self.parse_email_list(self.staging_invited_emails)

    def permits_registration(self, email: str) -> bool:
        if self.app_environment == "production":
            return self.public_registration_enabled or email.lower() in self.parse_email_list(self.production_prelaunch_emails)
        return self.permits_account(email)

    def permits_account(self, email: str) -> bool:
        return self.app_environment != "staging" or email.lower() in self.invited_emails

    @property
    def registration_mode(self) -> str:
        if self.app_environment == "staging":
            return "invite-only" if self.invited_emails else "closed"
        if self.app_environment == "production" and not self.public_registration_enabled:
            return "invite-only" if self.parse_email_list(self.production_prelaunch_emails) else "closed"
        return "open"

    @property
    def flags(self) -> dict[str, bool]:
        return {
            key.removesuffix("_enabled"): getattr(self, key)
            for key in type(self).model_fields if key.endswith("_enabled")
        }

    @model_validator(mode="after")
    def validate_environment(self):
        if self.app_environment == "staging":
            try:
                self.invited_emails
            except EmailNotValidError:
                raise ValueError("STAGING_INVITED_EMAILS must contain valid email addresses.") from None
        if self.app_environment == "production":
            try:
                self.parse_email_list(self.production_prelaunch_emails)
            except EmailNotValidError:
                raise ValueError("PRODUCTION_PRELAUNCH_EMAILS must contain valid email addresses.") from None
            if self.openrouter_api_key and self.openrouter_model and not self.openrouter_model.endswith(":free"):
                raise ValueError("Select an explicit :free OpenRouter model in production.")
        for origin in self.origins:
            parsed = urlsplit(origin)
            if (parsed.scheme not in ({"https"} if self.deployed else {"http", "https"})
                    or not parsed.hostname or parsed.username or parsed.password or parsed.path
                    or "?" in origin or "#" in origin or "*" in origin):
                raise ValueError("FRONTEND_ORIGINS must contain explicit origins with no paths or wildcards.")
            parsed.port  # Reject invalid port syntax.
        if not self.deployed:
            return self
        secret = self.secret_key.get_secret_value()
        if len(secret.encode()) < 32 or len(set(secret)) < 12 or "replace" in secret.lower():
            raise ValueError("Use a randomly generated SECRET_KEY with at least 32 bytes.")
        if (
            not self.hosts
            or not all(re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?", host) for host in self.hosts)
        ):
            raise ValueError("Set ALLOWED_HOSTS to explicit staging or production hostnames.")
        if not self.upload_root.is_absolute() or not self.upload_root.is_dir():
            raise ValueError("UPLOAD_ROOT must be an existing absolute directory for private files.")
        if self.database_url.scheme != "postgresql+psycopg":
            raise ValueError("Use the postgresql+psycopg database URL scheme.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
