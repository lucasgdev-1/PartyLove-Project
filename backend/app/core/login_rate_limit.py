"""Rate limiting simples e limitado em memória para tentativas de login."""

from collections import OrderedDict, deque
from math import ceil
from threading import Lock
from time import monotonic
import hashlib


class LoginAttemptLimiter:
    def __init__(
        self,
        max_attempts: int = 10,
        window_seconds: int = 900,
        max_clients: int = 4096,
    ) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self.max_clients = max_clients
        self._attempts: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()

    def check(self, client_key: str, now: float | None = None) -> int:
        """Registra a tentativa e retorna segundos de espera, ou zero."""
        current_time = monotonic() if now is None else now
        key = hashlib.sha256(client_key.encode("utf-8", errors="replace")).hexdigest()
        with self._lock:
            attempts = self._attempts.get(key)
            if attempts is None:
                if len(self._attempts) >= self.max_clients:
                    self._attempts.popitem(last=False)
                attempts = deque()
                self._attempts[key] = attempts
            else:
                self._attempts.move_to_end(key)

            cutoff = current_time - self.window_seconds
            while attempts and attempts[0] <= cutoff:
                attempts.popleft()

            if len(attempts) >= self.max_attempts:
                return max(1, ceil(attempts[0] + self.window_seconds - current_time))

            attempts.append(current_time)
            return 0
