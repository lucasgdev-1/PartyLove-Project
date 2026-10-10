import asyncio
import io
import tempfile
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

from starlette.requests import Request

from app.api.google_drive import local_media_file
from app.services import media_storage


class FakeQuery:
    def __init__(self, value):
        self.value = value

    def filter(self, *_conditions):
        return self

    def first(self):
        return self.value


class FakeDatabase:
    def __init__(self, value):
        self.value = value

    def query(self, _model):
        return FakeQuery(self.value)


class LocalMediaEndpointTests(unittest.TestCase):
    def test_signed_range_request_streams_video_bytes(self):
        storage_root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory(dir=storage_root) as directory, \
             patch.object(media_storage.settings, "MEDIA_STORAGE_DRIVER", "local"), \
             patch.object(media_storage.settings, "MEDIA_STORAGE_LOCAL_PATH", directory), \
             patch.object(media_storage.settings, "MEDIA_PLAYBACK_URL_TTL_SECONDS", 600), \
             patch.object(media_storage.settings, "SECRET_KEY", "test-secret"):
            key = "rooms/1/media/2/sample.mp4"
            media_storage.upload(io.BytesIO(b"0123456789"), key, "video/mp4")
            url = urlparse(media_storage.playback_url(key, "http://localhost:8000"))
            query = parse_qs(url.query)
            job = type("Job", (), {
                "storage_object_key": key,
                "status": "ready",
                "deleted_at": None,
                "expires_at": None,
                "mime_type": "video/mp4",
            })()
            request = Request({
                "type": "http",
                "method": "GET",
                "path": url.path,
                "headers": [(b"range", b"bytes=2-5")],
                "query_string": url.query.encode(),
                "server": ("localhost", 8000),
                "scheme": "http",
            })

            response = local_media_file(
                key,
                request,
                int(query["expires"][0]),
                query["signature"][0],
                FakeDatabase(job),
            )
            body = asyncio.run(_collect_body(response))

            self.assertEqual(response.status_code, 206)
            self.assertEqual(response.headers["content-range"], "bytes 2-5/10")
            self.assertEqual(body, b"2345")


async def _collect_body(response):
    return b"".join([chunk async for chunk in response.body_iterator])


if __name__ == "__main__":
    unittest.main()
