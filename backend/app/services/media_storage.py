"""Local development or private S3-compatible storage for temporary room media."""
import hashlib
import hmac
import shutil
import time
from pathlib import Path
from urllib.parse import quote

from app.core.config import settings


def _local_path(key: str) -> Path:
    root = Path(settings.MEDIA_STORAGE_LOCAL_PATH).resolve()
    target = (root / key).resolve()
    if target == root or root not in target.parents:
        raise ValueError("Chave de mídia inválida")
    return target


def is_configured() -> bool:
    if settings.MEDIA_STORAGE_DRIVER == "local":
        return bool(settings.MEDIA_STORAGE_LOCAL_PATH and settings.SECRET_KEY)
    return all((settings.MEDIA_STORAGE_ENDPOINT, settings.MEDIA_STORAGE_BUCKET,
                settings.MEDIA_STORAGE_ACCESS_KEY_ID, settings.MEDIA_STORAGE_SECRET_ACCESS_KEY))


def client():
    if settings.MEDIA_STORAGE_DRIVER != "s3" or not is_configured():
        raise RuntimeError("Armazenamento privado de mídia não configurado")
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=settings.MEDIA_STORAGE_ENDPOINT,
        region_name=settings.MEDIA_STORAGE_REGION,
        aws_access_key_id=settings.MEDIA_STORAGE_ACCESS_KEY_ID,
        aws_secret_access_key=settings.MEDIA_STORAGE_SECRET_ACCESS_KEY,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def upload(fileobj, key: str, content_type: str) -> None:
    if settings.MEDIA_STORAGE_DRIVER == "local":
        target = _local_path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("wb") as output:
            shutil.copyfileobj(fileobj, output, length=1024 * 1024)
        return
    client().upload_fileobj(
        fileobj, settings.MEDIA_STORAGE_BUCKET, key,
        ExtraArgs={"ContentType": content_type, "Metadata": {"temporary": "true"}},
    )


def playback_url(key: str, public_base_url: str | None = None) -> str:
    if settings.MEDIA_STORAGE_DRIVER == "local":
        expires = int(time.time()) + max(60, min(settings.MEDIA_PLAYBACK_URL_TTL_SECONDS, 3600))
        message = f"{key}:{expires}".encode()
        signature = hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()
        path = quote(key, safe="/")
        base = (public_base_url or "http://localhost:8000").rstrip("/")
        return f"{base}/api/integrations/google-drive/local-media/{path}?expires={expires}&signature={signature}"
    return client().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.MEDIA_STORAGE_BUCKET, "Key": key},
        ExpiresIn=max(60, min(settings.MEDIA_PLAYBACK_URL_TTL_SECONDS, 3600)),
    )


def delete(key: str) -> None:
    if settings.MEDIA_STORAGE_DRIVER == "local":
        try:
            _local_path(key).unlink(missing_ok=True)
        except ValueError:
            return
        return
    client().delete_object(Bucket=settings.MEDIA_STORAGE_BUCKET, Key=key)


def verify_local_playback(key: str, expires: int, signature: str) -> Path | None:
    if settings.MEDIA_STORAGE_DRIVER != "local" or expires < int(time.time()):
        return None
    expected = hmac.new(
        settings.SECRET_KEY.encode(), f"{key}:{expires}".encode(), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, signature):
        return None
    try:
        return _local_path(key)
    except ValueError:
        return None
