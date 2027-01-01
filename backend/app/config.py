"""
TrainingHub Pro - Configuracion del Backend
"""

from functools import lru_cache
from pydantic_settings import BaseSettings
from pydantic import field_validator
from typing import List


class Settings(BaseSettings):
    """Configuracion de la aplicacion."""

    # App
    APP_NAME: str = "TrainingHub Pro API"
    APP_VERSION: str = "2.0.0"
    DEBUG: bool = False

    # Server
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # CORS - accepts "*" or comma-separated URLs
    CORS_ORIGINS: str = "http://localhost:3000"

    @field_validator('CORS_ORIGINS', mode='before')
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, list):
            return ','.join(v)
        return v

    @property
    def cors_origins_list(self) -> List[str]:
        """Returns CORS origins as a list."""
        if self.CORS_ORIGINS == "*":
            return ["*"]
        return [origin.strip() for origin in self.CORS_ORIGINS.split(',')]

    # Supabase
    SUPABASE_URL: str
    SUPABASE_ANON_KEY: str
    SUPABASE_SERVICE_ROLE_KEY: str

    # JWT
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 horas

    # Storage
    STORAGE_BUCKET_LOGOS: str = "logos"
    STORAGE_BUCKET_GRAFICOS: str = "graficos"
    STORAGE_BUCKET_PDFS: str = "pdfs"

    # Claude API (único proveedor de IA) — enrutado híbrido por niveles:
    #   FAST  → barato y rápido: chats interactivos, ediciones, recomendaciones
    #   CLAUDE_MODEL → equilibrado: análisis y generación de tareas
    #   HEAVY → solo donde aporta: diagramas y estructurado complejo
    ANTHROPIC_API_KEY: str | None = None
    # Sala tablet-ordenador: servidor TURN (Cloudflare Realtime). Sin estas dos, solo STUN (como hasta ahora).
    CLOUDFLARE_TURN_KEY_ID: str | None = None
    CLOUDFLARE_TURN_API_TOKEN: str | None = None
    AI_PROVIDER: str = "claude"
    CLAUDE_MODEL: str = "claude-sonnet-4-6"
    CLAUDE_MODEL_FAST: str = "claude-haiku-4-5"
    CLAUDE_MODEL_HEAVY: str = "claude-fable-5"

    # Google Gemini API (deprecated, kept for backward compat)
    GEMINI_API_KEY: str | None = None
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_TEMPERATURE: float = 1.0

    # DeepSeek (free tier via OpenAI-compatible API)
    DEEPSEEK_API_KEY: str | None = None
    DEEPSEEK_MODEL: str = "deepseek-chat"
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"

    # Cerebras (free tier via OpenAI-compatible API)
    CEREBRAS_API_KEY: str | None = None
    CEREBRAS_MODEL: str = "qwen-3-235b"
    CEREBRAS_BASE_URL: str = "https://api.cerebras.ai/v1"

    # Groq (free tier via OpenAI-compatible API)
    GROQ_API_KEY: str | None = None
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    GROQ_BASE_URL: str = "https://api.groq.com/openai/v1"

    # AI Provider Chain — solo Anthropic (los proveedores OpenAI-compatible
    # siguen en el código y pueden reactivarse vía esta env si hiciera falta)
    AI_PROVIDER_CHAIN: str = "claude"

    # Medical data encryption (AES-256-GCM, base64-encoded 32-byte key)
    MEDICAL_ENCRYPTION_KEY: str | None = None

    # Email service
    RESEND_API_KEY: str | None = None
    FRONTEND_URL: str = "http://localhost:3000"

    # Super admin (comma-separated emails with platform-wide access)
    SUPERADMIN_EMAILS: str = ""

    # Stripe (for payment integration)
    STRIPE_SECRET_KEY: str | None = None
    STRIPE_WEBHOOK_SECRET: str | None = None

    # Error Monitoring
    SENTRY_DSN: str | None = None

    # Cloudflare R2 — recortes de revisión (el partido entero no se sube).
    # Si están las 5, el navegador sube directo a R2 y no se usa el bucket de 50MB de Supabase.
    R2_ACCOUNT_ID: str | None = None
    R2_ACCESS_KEY_ID: str | None = None
    R2_SECRET_ACCESS_KEY: str | None = None
    R2_BUCKET: str = "revision-clips"
    R2_PUBLIC_BASE_URL: str | None = None

    # Gemini (Google AI Studio) — descripción y etiquetado de cortes con IA.
    GEMINI_API_KEY: str | None = None
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_VIDEO_FPS: float = 2.0

    @field_validator(
        "R2_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BUCKET",
        "R2_PUBLIC_BASE_URL",
        "GEMINI_API_KEY",
        mode="before",
    )
    @classmethod
    def strip_r2_values(cls, v):
        """Render pega a veces un salto de línea; eso rompe la firma SigV4 (PUT 403 sin CORS)."""
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v

    # Redis (rate limiting, optional)
    REDIS_URL: str | None = None

    # RFAF scraper — la federación bloquea muchas IPs de datacenter (Render).
    # Opcional: proxy residencial en España o ScraperAPI (https://www.scraperapi.com).
    RFAF_HTTP_PROXY: str | None = None
    RFAF_HTTPS_PROXY: str | None = None
    SCRAPERAPI_KEY: str | None = None
    RFAF_USE_CURL_CFFI: bool = True
    RFAF_MIN_REQUEST_INTERVAL_SEC: float = 0.45
    RFAF_FETCH_MAX_RETRIES: int = 5
    RFAF_SESSION_MAX_AGE_SEC: int = 1800

    class Config:
        env_file = ".env"
        case_sensitive = True
        extra = "ignore"


@lru_cache()
def get_settings() -> Settings:
    """Obtiene la configuracion cacheada."""
    return Settings()
