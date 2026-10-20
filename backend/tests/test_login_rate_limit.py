import unittest
from unittest.mock import patch

from fastapi import HTTPException, Request

from app.core.login_rate_limit import LoginAttemptLimiter
from app.api.auth import _login_limiter, login
from app.schemas.auth import LoginRequest


class LoginAttemptLimiterTests(unittest.TestCase):
    def test_limits_repeated_attempts_and_expires_the_window(self):
        limiter = LoginAttemptLimiter(max_attempts=2, window_seconds=60)

        self.assertEqual(limiter.check("client-a", now=100), 0)
        self.assertEqual(limiter.check("client-a", now=110), 0)
        self.assertGreater(limiter.check("client-a", now=120), 0)
        self.assertEqual(limiter.check("client-a", now=161), 0)

    def test_clients_have_independent_buckets(self):
        limiter = LoginAttemptLimiter(max_attempts=1, window_seconds=60)

        self.assertEqual(limiter.check("client-a", now=100), 0)
        self.assertGreater(limiter.check("client-a", now=101), 0)
        self.assertEqual(limiter.check("client-b", now=101), 0)

    def test_login_endpoint_returns_retry_after_when_limited(self):
        request = Request({
            "type": "http",
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": "/api/auth/login",
            "raw_path": b"/api/auth/login",
            "query_string": b"",
            "headers": [],
            "client": ("192.0.2.1", 1234),
            "server": ("testserver", 80),
        })
        payload = LoginRequest(identifier="visitante", password="senha123")

        with patch.object(_login_limiter, "check", return_value=42):
            with self.assertRaises(HTTPException) as caught:
                login(payload, request, db=None)

        self.assertEqual(caught.exception.status_code, 429)
        self.assertEqual(caught.exception.headers["Retry-After"], "42")


if __name__ == "__main__":
    unittest.main()
