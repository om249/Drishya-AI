from functools import lru_cache

from pydantic import Field, PostgresDsn
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or backend/.env."""

    database_url: PostgresDsn
    secret_key: str

    # Gemini - Primary AI provider
    gemini_model: str | None = None
    gemini_api_key: str | None = None

    # Groq - First fallback
    groq_api_key: str | None = None
    groq_model: str | None = None

    # OpenRouter - Second fallback
    openrouter_api_key: str | None = None
    openrouter_model: str | None = None

    frontend_origins: str = ""
    resume_version_limit: int = Field(default=30, ge=5, le=100)

    # Authentication
    access_token_expire_minutes: int = 60 * 24

    # Email / OTP
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()

