from functools import lru_cache
from typing import List
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    """Configurações globais tipadas da aplicação LoveParty."""

    APP_NAME: str = "LoveParty API"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False

    # Persistência de Dados
    DATABASE_URL: str = "sqlite:///./watchparty.db"

    # Segurança e Sessão
    SECRET_KEY: str = Field(
        min_length=32,
        description="Chave criptográfica aleatória para assinatura de tokens de acesso",
    )
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, value: str) -> str:
        secret = value.strip()
        known_unsafe_values = {
            "watchparty-insecure-development-secret-key-32b-min",
            "change-me-to-a-very-secure-random-token-secret-key-32b",
        }
        if len(secret) < 32 or secret.casefold() in known_unsafe_values or secret.casefold().startswith(
            ("change-me", "replace-me", "your-secret", "placeholder")
        ):
            raise ValueError("SECRET_KEY deve ser uma chave aleatória com pelo menos 32 caracteres")
        return secret


    # Cross-Origin Resource Sharing
    CORS_ORIGINS: List[str] = ["http://localhost:5173"]

    # Taxa de Controle e Resiliência
    RATE_LIMIT_PER_MINUTE: int = 60
    LOGIN_RATE_LIMIT_ATTEMPTS: int = Field(default=10, ge=1, le=100)
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = Field(default=900, ge=60, le=86400)

    # Mecanismo de Sincronização de Reprodução
    SYNC_TOLERANCE_MS: int = 500
    SYNC_INTERVAL_MS: int = 5000

    # Integração opcional com Google Drive. Sem essas configurações, o app
    # informa indisponibilidade em vez de simular conexão ou reprodução.
    GOOGLE_CLIENT_ID: str | None = None
    GOOGLE_CLIENT_SECRET: str | None = None
    GOOGLE_PICKER_API_KEY: str | None = None
    GOOGLE_CLOUD_PROJECT_NUMBER: str | None = None
    GOOGLE_OAUTH_REDIRECT_URI: str | None = None
    OAUTH_TOKEN_ENCRYPTION_KEY: str | None = None

    # Armazenamento local é indicado para desenvolvimento sem custo; S3 para produção.
    MEDIA_STORAGE_DRIVER: str = "s3"
    MEDIA_STORAGE_LOCAL_PATH: str = "./var/media"
    # Bucket privado S3-compatível para cópias temporárias de mídia.
    MEDIA_STORAGE_ENDPOINT: str | None = None
    MEDIA_STORAGE_REGION: str = "auto"
    MEDIA_STORAGE_BUCKET: str | None = None
    MEDIA_STORAGE_ACCESS_KEY_ID: str | None = None
    MEDIA_STORAGE_SECRET_ACCESS_KEY: str | None = None
    MEDIA_MAX_FILE_BYTES: int = 0
    MEDIA_TEMP_TTL_HOURS: int = 0
    MEDIA_PLAYBACK_URL_TTL_SECONDS: int = 600

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

@lru_cache
def get_settings() -> Settings:
    """Retorna instância única cacheada dos parâmetros de runtime."""
    return Settings()

settings = get_settings()
