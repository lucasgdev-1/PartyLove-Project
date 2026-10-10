"""Busca pública de vídeos do YouTube sem chave de API ou download de mídia."""

import re
import time
from html import unescape

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

from app.api.deps import get_current_user
from app.models import User

router = APIRouter(prefix="/api/youtube", tags=["youtube"])

CACHE_SECONDS = 600
_cache: dict[str, tuple[float, list[dict[str, str]]]] = {}


class YouTubeSearchResult(BaseModel):
    id: str
    title: str
    channel: str
    thumbnail: str


@router.get("/search", response_model=list[YouTubeSearchResult])
def search_videos(
    query: str = Query(..., min_length=2, max_length=100),
    _user: User = Depends(get_current_user),
) -> list[dict[str, str]]:
    """Read only search metadata; playback remains in the YouTube iframe."""
    term = query.strip()
    if len(term) < 2:
        raise HTTPException(status_code=422, detail="Digite pelo menos 2 caracteres para buscar.")

    cache_key = term.casefold()
    cached = _cache.get(cache_key)
    if cached and time.monotonic() - cached[0] < CACHE_SECONDS:
        return cached[1]

    options = {
        "extract_flat": "in_playlist",
        "skip_download": True,
        "quiet": True,
        "no_warnings": True,
        "ignoreerrors": True,
        "socket_timeout": 10,
    }
    try:
        with YoutubeDL(options) as extractor:
            data = extractor.extract_info(f"ytsearch12:{term}", download=False)
    except (DownloadError, OSError):
        raise HTTPException(status_code=502, detail="Não foi possível buscar vídeos no YouTube agora. Tente novamente.") from None

    results: list[dict[str, str]] = []
    for entry in (data or {}).get("entries") or []:
        if not isinstance(entry, dict):
            continue
        video_id = entry.get("id", "")
        if not isinstance(video_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            continue
        results.append({
            "id": video_id,
            "title": unescape(str(entry.get("title") or "Vídeo do YouTube")),
            "channel": unescape(str(entry.get("channel") or entry.get("uploader") or "")),
            "thumbnail": f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg",
        })

    if len(_cache) >= 64:
        _cache.pop(next(iter(_cache)))
    _cache[cache_key] = (time.monotonic(), results)
    return results
