from datetime import datetime, timezone
from html import escape
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import bearer_scheme, get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.models import DriveMediaImport, GoogleDriveConnection, User
from app.services import google_drive_service as drive
from app.services import media_storage
from app.services.media_streaming import parse_byte_range

router = APIRouter(prefix="/api/integrations/google-drive", tags=["Google Drive"])


class ConnectRequest(BaseModel):
    frontend_origin: str = Field(min_length=1, max_length=500)


class PickerFileRequest(BaseModel):
    file_id: str = Field(min_length=1, max_length=255)


@router.get("/status")
def status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    connection = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.user_id == user.id,
        GoogleDriveConnection.revoked_at.is_(None),
    ).first()
    return {
        "configured": not drive.missing_configuration(),
        "missing_configuration": drive.missing_configuration(),
        "connected": connection is not None,
        "account_email": connection.account_email if connection else None,
        "picker": ({
            "api_key": settings.GOOGLE_PICKER_API_KEY,
            "project_number": settings.GOOGLE_CLOUD_PROJECT_NUMBER,
        } if not drive.missing_configuration() else None),
    }


@router.post("/connect")
def connect(payload: ConnectRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"authorization_url": drive.create_oauth_authorization(db, user.id, payload.frontend_origin)}


@router.get("/callback", response_class=HTMLResponse)
async def callback(code: str | None = None, state: str | None = None, error: str | None = None, db: Session = Depends(get_db)):
    oauth_state = drive.consume_oauth_state(db, state or "")
    if oauth_state is None:
        return HTMLResponse("<p>Esta autorização expirou. Feche esta janela e tente novamente.</p>", status_code=400)
    success = False
    if code and not error:
        try:
            token_data = await drive.exchange_code(code, oauth_state.pkce_verifier)
            refresh_token = token_data.get("refresh_token")
            if not refresh_token:
                existing = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.user_id == oauth_state.user_id).first()
                if existing:
                    refresh_token = drive.decrypt_token(existing.refresh_token_encrypted)
            if not refresh_token:
                raise ValueError("refresh token não fornecido")
            import httpx
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.get("https://www.googleapis.com/oauth2/v2/userinfo", headers={"Authorization": f"Bearer {token_data['access_token']}"})
            email = response.json().get("email") if response.is_success else None
            connection = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.user_id == oauth_state.user_id).first()
            if connection is None:
                connection = GoogleDriveConnection(user_id=oauth_state.user_id, refresh_token_encrypted=drive.encrypt_token(refresh_token), scopes=token_data.get("scope", drive.GOOGLE_SCOPE))
                db.add(connection)
            else:
                connection.refresh_token_encrypted = drive.encrypt_token(refresh_token)
                connection.scopes = token_data.get("scope", drive.GOOGLE_SCOPE)
                connection.revoked_at = None
            connection.account_email = email
            connection.updated_at = datetime.now(timezone.utc)
            db.commit()
            success = True
        except Exception:
            db.rollback()
    target_origin = escape(oauth_state.frontend_origin, quote=True)
    result = "true" if success else "false"
    return HTMLResponse(f"""<!doctype html><meta charset="utf-8"><title>Google Drive</title>
<body style="font:16px system-ui;background:#10081b;color:white;text-align:center;padding:3rem">
<p>{'Google Drive conectado. Você pode fechar esta janela.' if success else 'Não foi possível conectar o Google Drive. Feche esta janela e tente novamente.'}</p>
<script>if(window.opener){{window.opener.postMessage({{type:'loveparty-google-drive-oauth',success:{result}}},'{target_origin}');window.close();}}else{{window.location.replace('{target_origin}/create?googleDriveConnected={result}');}}</script></body>""")


@router.post("/picker-token")
async def picker_token(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    drive.require_integration_config()
    connection = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.user_id == user.id, GoogleDriveConnection.revoked_at.is_(None)).first()
    if connection is None:
        raise HTTPException(status_code=409, detail="Conecte uma conta Google antes de abrir o seletor.")
    token = await drive.refresh_access_token(connection)
    # Token de curta duração usado em memória pelo Picker. Nunca é persistido ou retornado a convidados.
    return {"access_token": token, "expires_in": 300, "api_key": settings.GOOGLE_PICKER_API_KEY, "project_number": settings.GOOGLE_CLOUD_PROJECT_NUMBER}


@router.post("/file-metadata")
async def file_metadata(payload: PickerFileRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    drive.require_integration_config()
    connection = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.user_id == user.id, GoogleDriveConnection.revoked_at.is_(None)).first()
    if connection is None:
        raise HTTPException(status_code=409, detail="Conecte uma conta Google antes de selecionar vídeos.")
    access_token = await drive.refresh_access_token(connection)
    metadata = await drive.fetch_drive_file(payload.file_id, access_token)
    return {"name": metadata["name"], "mime_type": metadata["mime_type"], "size_bytes": metadata["size_bytes"]}


@router.delete("/connection")
async def disconnect(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    revoked = True
    connection = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.user_id == user.id, GoogleDriveConnection.revoked_at.is_(None)).first()
    if connection:
        refresh_token = drive.decrypt_token(connection.refresh_token_encrypted)
        try:
            await drive.revoke_token(refresh_token)
        except Exception:
            revoked = False
        db.delete(connection)
        db.commit()
    return {"connected": False, "google_revocation_confirmed": revoked}


def authorized_import(code: str, media_id: int, credentials, db: Session):
    from app.core.security import decode_access_token
    from app.models import Room, RoomParticipant

    token = credentials.credentials if credentials else None
    payload = decode_access_token(token) if token else None
    if not payload:
        raise HTTPException(status_code=401, detail="Autenticação necessária")
    room = db.query(Room).filter(Room.code == code.upper()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Sala não encontrada")
    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Token inválido")
    if payload.get("actor") == "guest" and payload.get("room") != room.code:
        raise HTTPException(status_code=403, detail="Este acesso de convidado não pertence a esta sala")
    participant = db.query(RoomParticipant).filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == user_id).first()
    if participant is None:
        raise HTTPException(status_code=403, detail="Entre na sala para acessar o vídeo")
    job = db.query(DriveMediaImport).filter(DriveMediaImport.room_id == room.id, DriveMediaImport.media_id == media_id).first()
    if job is None:
        raise HTTPException(status_code=404, detail="Vídeo temporário não encontrado")
    return job


@router.get("/rooms/{code}/media/{media_id}/status")
def import_status(code: str, media_id: int, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme), db: Session = Depends(get_db)):
    job = authorized_import(code, media_id, credentials, db)
    return {"status": job.status, "progress_percent": job.progress_percent, "duration_seconds": job.duration_seconds, "error_code": job.error_code, "message": job.safe_error_message}


@router.get("/rooms/{code}/media/{media_id}/playback")
def import_playback_url(code: str, media_id: int, request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme), db: Session = Depends(get_db)):
    job = authorized_import(code, media_id, credentials, db)
    if job.status != "ready" or not job.storage_object_key:
        raise HTTPException(status_code=409, detail="O vídeo ainda está sendo preparado.")
    if job.expires_at:
        expires_at = job.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at <= datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="O arquivo temporário expirou.")
    return {
        "url": media_storage.playback_url(job.storage_object_key, str(request.base_url)),
        "expires_in": max(60, min(settings.MEDIA_PLAYBACK_URL_TTL_SECONDS, 3600)),
    }


@router.get("/local-media/{key:path}")
def local_media_file(key: str, request: Request, expires: int, signature: str, db: Session = Depends(get_db)):
    path = media_storage.verify_local_playback(key, expires, signature)
    if path is None:
        raise HTTPException(status_code=403, detail="Link de reprodução inválido ou expirado.")
    job = db.query(DriveMediaImport).filter(
        DriveMediaImport.storage_object_key == key,
        DriveMediaImport.status == "ready",
        DriveMediaImport.deleted_at.is_(None),
    ).first()
    if job is None:
        raise HTTPException(status_code=404, detail="Vídeo temporário não encontrado.")
    if job.expires_at:
        expires_at = job.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at <= datetime.now(timezone.utc):
            raise HTTPException(status_code=410, detail="O arquivo temporário expirou.")
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Arquivo temporário não encontrado.")

    size = path.stat().st_size
    byte_range = parse_byte_range(request.headers.get("range"), size)
    if byte_range is None:
        raise HTTPException(
            status_code=416,
            detail="Intervalo de vídeo inválido.",
            headers={"Content-Range": f"bytes */{size}"},
        )
    start, end = byte_range
    length = end - start + 1

    def stream_file():
        with Path(path).open("rb") as media_file:
            media_file.seek(start)
            remaining = length
            while remaining:
                chunk = media_file.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
    }
    status_code = 200
    if request.headers.get("range"):
        status_code = 206
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return StreamingResponse(stream_file(), status_code=status_code, media_type=job.mime_type, headers=headers)
