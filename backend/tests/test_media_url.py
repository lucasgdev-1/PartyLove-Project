import unittest

from app.services.media_url import normalize_media_url


class MediaUrlTests(unittest.TestCase):
    def test_shared_watch_mobile_shorts_live_and_embed_links_use_the_same_video(self):
        video_id = "M7lc1UVf-VE"
        links = [
            f"https://www.youtube.com/watch?v={video_id}&t=30&list=other",
            f"https://youtu.be/{video_id}?si=share",
            f"https://m.youtube.com/watch?v={video_id}",
            f"https://www.youtube.com/shorts/{video_id}",
            f"https://youtube.com/live/{video_id}",
            f"https://www.youtube-nocookie.com/embed/{video_id}",
        ]
        for link in links:
            with self.subTest(link=link):
                provider, url, _ = normalize_media_url(link)
                self.assertEqual(provider, "youtube")
                self.assertEqual(url, f"https://www.youtube.com/watch?v={video_id}")

    def test_mp4_keeps_signed_query_parameters(self):
        url = "https://example.com/film.MP4?token=signature"
        self.assertEqual(normalize_media_url(url)[:2], ("mp4", url))

    def test_rejects_playlists_channels_invalid_ids_and_unsupported_web_pages(self):
        for link in [
            "https://youtube.com/playlist?list=test",
            "https://youtube.com/@channel",
            "https://youtube.com/watch?v=short",
            "https://example.com/watch?v=M7lc1UVf-VE",
            "https://youtube.com.evil.example/watch?v=M7lc1UVf-VE",
            "https://youtube.com@evil.example/watch?v=M7lc1UVf-VE",
            "javascript:alert(1)", "", None, 123,
        ]:
            with self.subTest(link=link):
                with self.assertRaises(ValueError):
                    normalize_media_url(link)

    def test_malformed_ports_and_hosts_are_validation_errors(self):
        for link in ["https://[invalid/watch", "https://youtu.be:bad/M7lc1UVf-VE", "https://youtube.com:9000/watch?v=M7lc1UVf-VE"]:
            with self.subTest(link=link):
                with self.assertRaises(ValueError):
                    normalize_media_url(link)


if __name__ == "__main__":
    unittest.main()
