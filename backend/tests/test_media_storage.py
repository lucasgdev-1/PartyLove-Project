import io
import tempfile
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

from app.services import media_storage
from app.services.media_streaming import parse_byte_range


class LocalMediaStorageTests(unittest.TestCase):
    def test_local_upload_signed_playback_and_delete(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[1]) as directory, \
             patch.object(media_storage.settings, "MEDIA_STORAGE_DRIVER", "local"), \
             patch.object(media_storage.settings, "MEDIA_STORAGE_LOCAL_PATH", directory), \
             patch.object(media_storage.settings, "MEDIA_PLAYBACK_URL_TTL_SECONDS", 600), \
             patch.object(media_storage.settings, "SECRET_KEY", "test-secret"):
            key = "rooms/4/media/9/test-video.mp4"
            media_storage.upload(io.BytesIO(b"video bytes"), key, "video/mp4")

            stored = Path(directory, *key.split("/"))
            self.assertEqual(stored.read_bytes(), b"video bytes")

            url = media_storage.playback_url(key, "http://localhost:8000/")
            parsed = urlparse(url)
            query = parse_qs(parsed.query)
            self.assertEqual(parsed.netloc, "localhost:8000")
            self.assertTrue(parsed.path.endswith(key))
            self.assertEqual(
                media_storage.verify_local_playback(key, int(query["expires"][0]), query["signature"][0]),
                stored.resolve(),
            )
            self.assertIsNone(media_storage.verify_local_playback(key, int(query["expires"][0]), "invalid"))

            media_storage.delete(key)
            self.assertFalse(stored.exists())

    def test_local_storage_rejects_paths_outside_storage_root(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parents[1]) as directory, \
             patch.object(media_storage.settings, "MEDIA_STORAGE_LOCAL_PATH", directory):
            with self.assertRaises(ValueError):
                media_storage._local_path("../outside.mp4")

    def test_byte_ranges_support_full_open_and_suffix_ranges(self):
        self.assertEqual(parse_byte_range(None, 100), (0, 99))
        self.assertEqual(parse_byte_range("bytes=10-19", 100), (10, 19))
        self.assertEqual(parse_byte_range("bytes=90-", 100), (90, 99))
        self.assertEqual(parse_byte_range("bytes=-10", 100), (90, 99))
        self.assertIsNone(parse_byte_range("bytes=100-", 100))
        self.assertIsNone(parse_byte_range("bytes=1-2,4-5", 100))


if __name__ == "__main__":
    unittest.main()
