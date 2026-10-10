"""Helpers for efficient byte-range playback of locally stored media."""


def parse_byte_range(value: str | None, size: int) -> tuple[int, int] | None:
    """Return an inclusive byte range, or None when the request is invalid."""
    if value is None:
        return (0, size - 1) if size else None
    if not value.startswith("bytes=") or "," in value:
        return None
    start_text, separator, end_text = value[6:].partition("-")
    if not separator:
        return None
    try:
        if not start_text:
            suffix_length = int(end_text)
            if suffix_length <= 0:
                return None
            return max(0, size - suffix_length), size - 1
        start = int(start_text)
        end = int(end_text) if end_text else size - 1
    except ValueError:
        return None
    if start < 0 or end < start or start >= size:
        return None
    return start, min(end, size - 1)
