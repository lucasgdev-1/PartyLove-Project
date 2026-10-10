import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from yt_dlp.utils import DownloadError

from app.api import youtube
from app.models import User


class YouTubeSearchTests(unittest.TestCase):
    def setUp(self):
        youtube._cache.clear()
        self.user = User(id=1, username="Host", password_hash="account")

    def tearDown(self):
        youtube._cache.clear()

    def test_search_returns_video_cards_without_downloading_and_caches_query(self):
        extractor = MagicMock()
        extractor.__enter__.return_value = extractor
        extractor.extract_info.return_value = {
            "entries": [{
                "id": "M7lc1UVf-VE",
                "title": "Test &amp; preview",
                "channel": "Demo",
            }],
        }
        with patch.object(youtube, "YoutubeDL", return_value=extractor) as factory:
            first = youtube.search_videos(" test ", self.user)
            second = youtube.search_videos("TEST", self.user)

        self.assertEqual(first, second)
        self.assertEqual(first[0]["title"], "Test & preview")
        self.assertEqual(first[0]["id"], "M7lc1UVf-VE")
        extractor.extract_info.assert_called_once_with("ytsearch12:test", download=False)
        self.assertEqual(factory.call_count, 1)
        self.assertTrue(factory.call_args.args[0]["skip_download"])

    def test_search_failure_returns_retryable_error(self):
        extractor = MagicMock()
        extractor.__enter__.return_value = extractor
        extractor.extract_info.side_effect = DownloadError("blocked")
        with patch.object(youtube, "YoutubeDL", return_value=extractor):
            with self.assertRaises(HTTPException) as raised:
                youtube.search_videos("testing", self.user)
        self.assertEqual(raised.exception.status_code, 502)


if __name__ == "__main__":
    unittest.main()
