from functools import lru_cache
from typing import List
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    """Configurações globais tipadas da aplicação Watch Party."""

    APP_NAME: str = "Watch Party API"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False

    # Persistência de Dados
    DATABASE_URL: str = "sqlite:///./watchparty.db"

    # Segurança e Sessão
    SECRET_KEY: str = Field(
        default="watchparty-insecure-development-secret-key-32b-min",
        description="Chave criptográfica simétrica para assinatura de tokens de acesso",
    )
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # Cross-Origin Resource Sharing
    CORS_ORIGINS: List[str] = ["http://localhost:5173"]

    # Taxa de Controle e Resiliência
    RATE_LIMIT_PER_MINUTE: int = 60

    # Mecanismo de Sincronização de Reprodução
    SYNC_TOLERANCE_MS: int = 500
    SYNC_INTERVAL_MS: int = 5000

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