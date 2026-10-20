import unittest
import os
from unittest.mock import patch

from pydantic import ValidationError

from app.core.config import Settings


class SettingsSecurityTests(unittest.TestCase):
    def test_secret_key_is_required_instead_of_using_a_fallback(self):
        with patch.dict(os.environ):
            os.environ.pop("SECRET_KEY", None)
            with self.assertRaises(ValidationError):
                Settings(_env_file=None)

    def test_rejects_known_development_keys_and_placeholders(self):
        for secret in (
            "watchparty-insecure-development-secret-key-32b-min",
            "change-me-to-a-very-secure-random-token-secret-key-32b",
            "",
            "short-test-key",
        ):
            with self.subTest(secret_kind="empty" if not secret else "placeholder"):
                with self.assertRaises(ValidationError):
                    Settings(_env_file=None, SECRET_KEY=secret)

    def test_accepts_a_configured_key_with_sufficient_length(self):
        settings = Settings(_env_file=None, SECRET_KEY="test-only-random-key-0123456789abcdef0123456789abcdef")
        self.assertEqual(settings.SECRET_KEY, "test-only-random-key-0123456789abcdef0123456789abcdef")


if __name__ == "__main__":
    unittest.main()
