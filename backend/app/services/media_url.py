import re
from urllib.parse import parse_qs, urlparse


def normalize_media_url(value: object) -> tuple[str, str, str]:
    """Return provider, canonical URL and default title without fetching user URLs."""
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 500:
        raise ValueError("Cole um link de vídeo do YouTube, Vimeo ou uma URL direta de MP4.")
    url = value.strip()
    try:
        parsed = urlparse(url)
        hostname = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        raise ValueError("O link do vídeo é inválido.") from None
    if parsed.scheme not in {"http", "https"} or not hostname or parsed.username or parsed.password:
        raise ValueError("Use um link completo começando com https:// ou http://.")

    youtube_hosts = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}
    embed_hosts = {"youtube-nocookie.com", "www.youtube-nocookie.com"}
    if hostname in youtube_hosts | embed_hosts | {"youtu.be", "www.youtu.be"}:
        if port not in {None, 80, 443}:
            raise ValueError("O link do YouTube é inválido.")
        parts = parsed.path.strip("/").split("/")
        video_id = ""
        if hostname in {"youtu.be", "www.youtu.be"} and len(parts) == 1:
            video_id = parts[0]
        elif hostname in youtube_hosts and parsed.path.rstrip("/") == "/watch":
            video_id = parse_qs(parsed.query).get("v", [""])[0]
        elif len(parts) == 2 and parts[0] in {"embed", "shorts", "live"}:
            if hostname in youtube_hosts or parts[0] == "embed":
                video_id = parts[1]
        if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            raise ValueError("Cole o link de um vídeo do YouTube; links de canal ou playlist não são aceitos.")
        return "youtube", f"https://www.youtube.com/watch?v={video_id}", f"YouTube · {video_id}"

    if hostname in {"vimeo.com", "www.vimeo.com", "player.vimeo.com"}:
        if port not in {None, 80, 443}:
            raise ValueError("O link do Vimeo é inválido.")
        parts = [part for part in parsed.path.split("/") if part]
        if hostname == "player.vimeo.com":
            video_id = parts[1] if len(parts) == 2 and parts[0] == "video" else ""
        else:
            video_id = parts[0] if parts else ""
        if not re.fullmatch(r"\d{1,20}", video_id):
            raise ValueError("Cole o link de um vídeo do Vimeo; páginas de perfil e canais não são aceitos.")
        privacy_hash = parse_qs(parsed.query).get("h", [""])[0]
        if not privacy_hash and len(parts) == 2 and parts[0] == video_id:
            privacy_hash = parts[1]
        if privacy_hash and not re.fullmatch(r"[A-Za-z0-9]{8,64}", privacy_hash):
            raise ValueError("O código de privacidade do Vimeo é inválido.")
        canonical = f"https://vimeo.com/{video_id}"
        if privacy_hash:
            canonical += f"/{privacy_hash}"
        return "vimeo", canonical, f"Vimeo · {video_id}"

    if parsed.path.lower().endswith(".mp4"):
        return "mp4", url, parsed.path.rsplit("/", 1)[-1]
    raise ValueError("Esse link não é compatível. Use um vídeo do YouTube, Vimeo ou uma URL direta de MP4.")
