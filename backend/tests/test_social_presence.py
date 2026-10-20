import unittest
from unittest.mock import patch

from app.api import social


class SocialPresenceTests(unittest.TestCase):
    def setUp(self):
        social._presence_seen.clear()

    def tearDown(self):
        social._presence_seen.clear()

    def test_presence_expires_after_inactivity(self):
        social._presence_seen.update({1: 100.0, 2: 1.0})

        with patch.object(social.time, "monotonic", return_value=100.0 + social.PRESENCE_TTL_SECONDS):
            self.assertEqual(social.active_presence_ids(), set())

        self.assertEqual(social._presence_seen, {})

    def test_presence_is_active_within_ttl(self):
        social._presence_seen[7] = 100.0

        with patch.object(social.time, "monotonic", return_value=101.0):
            self.assertEqual(social.active_presence_ids(), {7})


if __name__ == "__main__":
    unittest.main()
