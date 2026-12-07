"""Application settings, loaded from environment variables (see .env.example)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # App
    app_name: str = "LearnLess AI"
    app_version: str = "0.1.0"
    app_env: str = "development"
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"
    backend_cors_origins: str = "http://localhost:3000"

    # PostgreSQL (secrets have no default: the app fails fast if they are missing)
    postgres_user: str
    postgres_password: str
    postgres_db: str
    postgres_host: str = "postgres"
    postgres_port: int = 5432

    # Redis
    redis_url: str = "redis://redis:6379/0"

    # MinIO / S3
    minio_endpoint: str = "minio:9000"
    minio_root_user: str
    minio_root_password: str
    minio_bucket: str = "learnless"
    minio_secure: bool = False

    # JWT (secret has no default: fails fast if missing, same as DB/MinIO secrets)
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 30

    # YouTube Data API. Optional at startup so the app and tests run without it;
    # saving a playlist returns a clear "service unavailable" error until it is set.
    youtube_api_key: str = ""

    # Transcript extraction pacing, retry, backoff, and cooldown (Phase 4)
    transcript_concurrency: int = 1
    transcript_request_delay_seconds: float = 1.5
    transcript_transient_retries: int = 2
    transcript_backoff_base_seconds: float = 1.5
    transcript_backoff_max_seconds: float = 15.0
    transcript_max_retries: int = 5
    transcript_video_retry_cooldown_seconds: int = 30
    transcript_rate_limit_cooldown_seconds: int = 120
    transcript_course_cooldown_seconds: int = 15

    # LLM API configuration for Phases 5-7 (optional; clearly labelled demo fallback if unset)
    llm_provider: str = "auto"  # auto | openai | gemini | none
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.backend_cors_origins.split(",") if o.strip()]

    @property
    def database_url(self) -> URL:
        # URL.create safely escapes special characters in the password
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    @property
    def s3_endpoint_url(self) -> str:
        scheme = "https" if self.minio_secure else "http"
        return f"{scheme}://{self.minio_endpoint}"


@lru_cache
def get_settings() -> Settings:
    return Settings()