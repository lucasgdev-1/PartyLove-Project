"""Google OAuth, metadata validation and private media storage helpers."""
from __future__ import annotations

import base64
import hashlib
import re
import secrets
from types import SimpleNamespace
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.google_drive import GoogleDriveConnection, GoogleOAuthState

GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file"
TOKEN_URL = "https://oauth2.googleapis.com/token"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"


def missing_configuration() -> list[str]:
    required = {
        "GOOGLE_CLIENT_ID": settings.GOOGLE_CLIENT_ID,
        "GOOGLE_CLIENT_SECRET": settings.GOOGLE_CLIENT_SECRET,
        "GOOGLE_PICKER_API_KEY": settings.GOOGLE_PICKER_API_KEY,
        "GOOGLE_CLOUD_PROJECT_NUMBER": settings.GOOGLE_CLOUD_PROJECT_NUMBER,
        "GOOGLE_OAUTH_REDIRECT_URI": settings.GOOGLE_OAUTH_REDIRECT_URI,
        "OAUTH_TOKEN_ENCRYPTION_KEY": settings.OAUTH_TOKEN_ENCRYPTION_KEY,
    }
    missing = [name for name, value in required.items() if not value]
    if settings.MEDIA_STORAGE_DRIVER == "s3":
        storage_required = {
            "MEDIA_STORAGE_ENDPOINT": settings.MEDIA_STORAGE_ENDPOINT,
            "MEDIA_STORAGE_BUCKET": settings.MEDIA_STORAGE_BUCKET,
            "MEDIA_STORAGE_ACCESS_KEY_ID": settings.MEDIA_STORAGE_ACCESS_KEY_ID,
            "MEDIA_STORAGE_SECRET_ACCESS_KEY": settings.MEDIA_STORAGE_SECRET_ACCESS_KEY,
        }
        missing.extend(name for name, value in storage_required.items() if not value)
    elif settings.MEDIA_STORAGE_DRIVER != "local":
        missing.append("MEDIA_STORAGE_DRIVER (use local ou s3)")
    elif not settings.MEDIA_STORAGE_LOCAL_PATH:
        missing.append("MEDIA_STORAGE_LOCAL_PATH")
    if settings.MEDIA_MAX_FILE_BYTES <= 0:
        missing.append("MEDIA_MAX_FILE_BYTES")
    if settings.MEDIA_TEMP_TTL_HOURS <= 0:
        missing.append("MEDIA_TEMP_TTL_HOURS")
    return missing


def require_integration_config() -> None:
    missing = missing_configuration()
    if missing:
        raise HTTPException(
            status_code=503,
            detail={"code": "google_drive_not_configured", "message": "Google Drive ainda não está configurado neste ambiente.", "missing": missing},
        )


def _fernet() -> Fernet:
    try:
        return Fernet((settings.OAUTH_TOKEN_ENCRYPTION_KEY or "").encode("ascii"))
    except Exception as exc:
        raise RuntimeError("OAUTH_TOKEN_ENCRYPTION_KEY inválida") from exc


def encrypt_token(token: str) -> str:
    return _fernet().encrypt(token.encode()).decode()


def decrypt_token(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError) as exc:
        raise RuntimeError("Não foi possível descriptografar credencial Google") from exc


def create_oauth_authorization(db: Session, user_id: int, frontend_origin: str) -> str:
    require_integration_config()
    allowed = {origin.rstrip("/") for origin in settings.CORS_ORIGINS}
    origin = frontend_origin.rstrip("/")
    if origin not in allowed:
        raise HTTPException(status_code=400, detail="Origem do aplicativo não autorizada")
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    db.add(GoogleOAuthState(
        user_id=user_id,
        state_hash=hashlib.sha256(state.encode()).hexdigest(),
        pkce_verifier=verifier,
        frontend_origin=origin,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
    ))
    db.commit()
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_OAUTH_REDIRECT_URI,
        "response_type": "code",
        "scope": GOOGLE_SCOPE + " https://www.googleapis.com/auth/userinfo.email",
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    return f"{AUTH_URL}?{urlencode(params)}"


def consume_oauth_state(db: Session, state: str) -> GoogleOAuthState | None:
    state_hash = hashlib.sha256(state.encode()).hexdigest()
    row = db.query(GoogleOAuthState).filter(GoogleOAuthState.state_hash == state_hash).first()
    if row is None:
        return None
    values = SimpleNamespace(
        user_id=row.user_id,
        pkce_verifier=row.pkce_verifier,
        frontend_origin=row.frontend_origin,
        expires_at=row.expires_at,
    )
    db.delete(row)
    db.commit()
    expires_at = values.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        return None
    return values


async def exchange_code(code: str, verifier: str) -> dict:
    require_integration_config()
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(TOKEN_URL, data={
            "code": code,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "redirect_uri": settings.GOOGLE_OAUTH_REDIRECT_URI,
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        })
    if response.is_error:
        raise HTTPException(status_code=502, detail="O Google não concluiu a autorização. Tente conectar novamente.")
    return response.json()


async def refresh_access_token(connection: GoogleDriveConnection) -> str:
    require_integration_config()
    refresh_token = decrypt_token(connection.refresh_token_encrypted)
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(TOKEN_URL, data={
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        })
    if response.is_error:
        raise HTTPException(status_code=502, detail="A autorização Google expirou. Conecte a conta novamente.")
    return response.json()["access_token"]


async def fetch_drive_file(file_id: str, access_token: str) -> dict:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,255}", file_id):
        raise HTTPException(status_code=422, detail="Identificador do vídeo do Google Drive inválido.")
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(
            f"https://www.googleapis.com/drive/v3/files/{file_id}",
            params={"fields": "id,name,mimeType,size,capabilities(canDownload),webViewLink"},
            headers={"Authorization": f"Bearer {access_token}"},
        )
    if response.is_error:
        raise HTTPException(status_code=422, detail="Não foi possível acessar o vídeo selecionado no Google Drive.")
    file = response.json()
    if not file.get("capabilities", {}).get("canDownload", False):
        raise HTTPException(status_code=422, detail="Este arquivo não permite download pelo Google Drive.")
    if not str(file.get("mimeType", "")).startswith("video/"):
        raise HTTPException(status_code=422, detail="Selecione um arquivo de vídeo compatível.")
    try:
        size = int(file["size"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=422, detail="O Google Drive não informou o tamanho do vídeo.")
    if size <= 0 or size > settings.MEDIA_MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="O vídeo excede o limite configurado para esta sala.")
    return {"id": file["id"], "name": str(file.get("name", "Vídeo do Google Drive"))[:500], "mime_type": file["mimeType"], "size_bytes": size}


async def revoke_token(token: str) -> None:
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post("https://oauth2.googleapis.com/revoke", params={"token": token})
        response.raise_for_status()

