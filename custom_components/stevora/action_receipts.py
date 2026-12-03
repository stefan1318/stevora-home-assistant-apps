"""Bound command replays within the lifetime of the running Hub."""
from time import monotonic


class ActionReceipts:
    """Track authenticated requests, including commands still executing."""

    def __init__(self, *, capacity=256, retention=600, clock=monotonic):
        self._capacity = capacity
        self._retention = retention
        self._clock = clock
        self._expires = {}

    def reserve(self, key):
        """Reserve a request before dispatching its service call."""
        now = self._clock()
        for completed, expires_at in list(self._expires.items()):
            if expires_at is not None and expires_at <= now:
                del self._expires[completed]
        if key in self._expires:
            return "duplicate_request"
        if len(self._expires) >= self._capacity:
            return "command_capacity"
        self._expires[key] = None
        return None

    def finish(self, key):
        """Protect the request ID for a bounded period after completion."""
        self._expires[key] = self._clock() + self._retention
