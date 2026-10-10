"""Persistent Google Drive importer. Run as a separate worker process."""
from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import tempfile
import time
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import or_

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.google_drive import DriveMediaImport, GoogleDriveConnection, GoogleOAuthState
from app.services.google_drive_service import decrypt_token
from app.services import media_storage

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("drive-media-worker")


def _access_token(connection: GoogleDriveConnection) -> str:
    with httpx.Client(timeout=20) as client:
        response = client.post("https://oauth2.googleapis.com/token", data={
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "refresh_token": decrypt_token(connection.refresh_token_encrypted),
            "grant_type": "refresh_token",
        })
    response.raise_for_status()
    return response.json()["access_token"]


def _validate_codecs(path: str) -> int:
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        raise RuntimeError("codec_validation_unavailable")
    result = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "stream=codec_type,codec_name", "-show_entries", "format=duration", "-of", "json", path],
        check=True, capture_output=True, text=True, timeout=45,
    )
    data = json.loads(result.stdout)
    streams = data.get("streams", [])
    video = next((item for item in streams if item.get("codec_type") == "video"), None)
    audio = next((item for item in streams if item.get("codec_type") == "audio"), None)
    if not video or video.get("codec_name") not in {"h264", "vp8", "vp9", "av1", "hevc"}:
        raise RuntimeError("video_codec_unsupported")
    if audio and audio.get("codec_name") not in {"aac", "opus", "vorbis", "mp3", "ac3", "eac3"}:
        raise RuntimeError("audio_codec_unsupported")
    return max(0, int(float(data.get("format", {}).get("duration", 0))))


def _fail(job_id: int, code: str, message: str, retryable: bool = False) -> None:
    with SessionLocal() as db:
        job = db.query(DriveMediaImport).filter(DriveMediaImport.id == job_id).first()
        if not job:
            return
        job.attempts += 1
        if retryable and job.attempts < 3:
            job.status, job.error_code = "queued", code
        else:
            job.status, job.error_code, job.safe_error_message = "failed", code, message
        job.progress_percent = None
        job.updated_at = datetime.now(timezone.utc)
        db.commit()


def process_one() -> bool:
    with SessionLocal() as db:
        stale_before = datetime.now(timezone.utc) - timedelta(minutes=15)
        query = db.query(DriveMediaImport).filter(or_(
            DriveMediaImport.status == "queued",
            (DriveMediaImport.status == "importing") & (DriveMediaImport.updated_at < stale_before),
        )).order_by(DriveMediaImport.created_at.asc())
        if db.bind.dialect.name != "sqlite":
            query = query.with_for_update(skip_locked=True)
        job = query.first()
        if job is None:
            return False
        job.status, job.progress_percent = "importing", 1
        job.updated_at = datetime.now(timezone.utc)
        db.commit()
        job_id = job.id
        owner_id = job.selected_by_user_id
        file_id = job.source_file_id
        expected_size = job.size_bytes
        mime_type = job.mime_type
        object_key = f"rooms/{job.room_id}/media/{job.media_id}/{os.urandom(12).hex()}"

    temp = tempfile.NamedTemporaryFile(suffix=".media", delete=False)
    temp_path = temp.name
    uploaded_key: str | None = None
    try:
        with SessionLocal() as db:
            connection = db.query(GoogleDriveConnection).filter(
                GoogleDriveConnection.user_id == owner_id,
                GoogleDriveConnection.revoked_at.is_(None),
            ).first()
            if connection is None:
                raise RuntimeError("google_connection_missing")
            token = _access_token(connection)
        downloaded = 0
        with httpx.stream(
            "GET", f"https://www.googleapis.com/drive/v3/files/{file_id}",
            params={"alt": "media"}, headers={"Authorization": f"Bearer {token}"}, timeout=60,
            follow_redirects=True,
        ) as response:
            response.raise_for_status()
            for chunk in response.iter_bytes(1024 * 1024):
                if not chunk:
                    continue
                downloaded += len(chunk)
                if downloaded > settings.MEDIA_MAX_FILE_BYTES or downloaded > expected_size:
                    raise RuntimeError("file_size_mismatch")
                temp.write(chunk)
                if downloaded % (8 * 1024 * 1024) < len(chunk):
                    with SessionLocal() as db:
                        current = db.query(DriveMediaImport).filter(DriveMediaImport.id == job_id).first()
                        if current:
                            current.progress_percent = min(75, 5 + int(downloaded * 70 / expected_size))
                            current.updated_at = datetime.now(timezone.utc)
                            db.commit()
        if downloaded != expected_size:
            raise RuntimeError("file_size_mismatch")
        temp.flush()
        temp.close()
        duration = _validate_codecs(temp_path)
        uploaded_key = object_key
        with open(temp_path, "rb") as upload_file:
            media_storage.upload(upload_file, object_key, mime_type)
        with SessionLocal() as db:
            current = db.query(DriveMediaImport).filter(DriveMediaImport.id == job_id).first()
            if current:
                current.status = "ready"
                current.progress_percent = 100
                current.storage_object_key = object_key
                current.duration_seconds = duration
                current.ready_at = datetime.now(timezone.utc)
                current.expires_at = current.ready_at + timedelta(hours=settings.MEDIA_TEMP_TTL_HOURS)
                current.updated_at = current.ready_at
                db.commit()
        log.info("Drive import %s ready", job_id)
    except httpx.HTTPStatusError as exc:
        log.warning("Drive import %s remote HTTP %s", job_id, exc.response.status_code)
        _fail(job_id, "drive_download_failed", "Não foi possível obter o vídeo do Google Drive.", exc.response.status_code >= 500)
    except Exception as exc:
        if uploaded_key:
            try:
                media_storage.delete(uploaded_key)
            except Exception:
                log.exception("Unable to clean orphaned media object for job=%s", job_id)
        code = str(exc) if str(exc) in {
            "codec_validation_unavailable", "video_codec_unsupported", "audio_codec_unsupported",
            "file_size_mismatch", "google_connection_missing",
        } else "import_failed"
        safe = {
            "codec_validation_unavailable": "A validação de vídeo não está disponível no servidor.",
            "video_codec_unsupported": "O formato de vídeo não é compatível com esta sala.",
            "audio_codec_unsupported": "O formato de áudio não é compatível com esta sala.",
            "file_size_mismatch": "O arquivo mudou ou não corresponde ao tamanho informado pelo Google Drive.",
            "google_connection_missing": "Reconecte sua conta Google e crie uma nova sala.",
        }.get(code, "Não foi possível preparar este vídeo para reprodução.")
        # HTTP client exceptions can embed a private Google Drive file ID in the URL.
        log.error("Drive import %s failed with code=%s", job_id, code)
        _fail(job_id, code, safe, code == "import_failed")
    finally:
        if not temp.closed:
            temp.close()
        try:
            os.unlink(temp_path)
        except FileNotFoundError:
            pass
    return True


def cleanup_expired() -> None:
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        deleted_states = db.query(GoogleOAuthState).filter(GoogleOAuthState.expires_at <= now).delete(synchronize_session=False)
        expired = db.query(DriveMediaImport).filter(
            DriveMediaImport.status == "ready",
            DriveMediaImport.expires_at.is_not(None),
            DriveMediaImport.expires_at <= now,
            DriveMediaImport.deleted_at.is_(None),
        ).all()
        for job in expired:
            key = job.storage_object_key
            if key:
                try:
                    media_storage.delete(key)
                except Exception:
                    log.exception("Unable to delete expired media job=%s", job.id)
                    continue
            job.status = "expired"
            job.storage_object_key = None
            job.deleted_at = now
        if expired or deleted_states:
            db.commit()


def main() -> None:
    log.info("Google Drive worker started")
    while True:
        cleanup_expired()
        if not process_one():
            time.sleep(2)


if __name__ == "__main__":
    main()
