"""STEVORA Home Hub: installation-scoped, non-invasive event and health coordinator.

This component listens to HA state changes; it never powers on, toggles,
or reconfigures entities. Home Assistant remains the authority for all actions.
The bounded journal stores event metadata in a private local Store. Entity
values are held in memory; Home Assistant supplies the authoritative states.
"""
from __future__ import annotations

import asyncio
from collections import deque
from copy import deepcopy
from datetime import datetime, timezone
from time import monotonic
from uuid import uuid4

from homeassistant.core import callback
from homeassistant.helpers.storage import Store

HUB_VERSION = "2.9"
STORAGE_VERSION = 1
SETTINGS_SCHEMA = 2
JOURNAL_SIZE = 250
JOURNAL_SAVE_DELAY = 15
EVENT_FIELDS = ("seq", "at", "entity_id", "kind", "severity")
DEFAULT_DOMAINS = (
    "climate", "light", "switch", "fan", "cover", "lock",
    "media_player", "sensor", "binary_sensor", "scene", "automation",
)
DEFAULT_SETTINGS = {
    "revision": 1,
    "track_events": True,
    "notifications_enabled": True,
    "notify_unavailable": True,
    "notify_recovered": True,
    "tracked_domains": list(DEFAULT_DOMAINS),
}


def normalized_settings(value):
    """Validate a persisted or incoming settings document without executing it."""
    value = value if isinstance(value, dict) else {}
    result = deepcopy(DEFAULT_SETTINGS)
    for key in ("track_events", "notifications_enabled",
                "notify_unavailable", "notify_recovered"):
        if type(value.get(key)) is bool:
            result[key] = value[key]
    domains = value.get("tracked_domains")
    if isinstance(domains, list) and all(isinstance(x, str) for x in domains):
        result["tracked_domains"] = sorted(set(domains) & set(DEFAULT_DOMAINS))
    revision = value.get("revision", 1)
    if isinstance(revision, int) and not isinstance(revision, bool) and revision > 0:
        result["revision"] = revision
    return result


class HomeHub:
    """Coordinator for one HA installation; no global shared user state."""

    def __init__(self, hass, entry):
        self.hass = hass
        self.entry_id = entry.entry_id
        self._store = Store(
            hass, STORAGE_VERSION, f"stevora.home_hub.{self.entry_id}",
            private=True, atomic_writes=True,
        )
        self._journal = Store(hass, 1, f"stevora.home_hub.events.{self.entry_id}", private=True, atomic_writes=True)
        self._lock = asyncio.Lock()
        self.settings = deepcopy(DEFAULT_SETTINGS)
        self._unsub = None
        self._started = False
        self._started_at = None
        self._events = deque(maxlen=JOURNAL_SIZE)
        self._next_seq = 1
        self._epoch = None
        self._last_event = {}

    @property
    def active(self):
        return self._started

    async def async_start(self):
        async with self._lock:
            if self._started:
                return
            saved = await self._store.async_load()
            if isinstance(saved, dict) and saved.get("schema_version") == SETTINGS_SCHEMA:
                self.settings = normalized_settings(saved.get("settings"))
            else:
                if isinstance(saved, dict) and "schema_version" in saved:
                    raise ValueError("Unsupported STEVORA Hub settings schema")
                self.settings = normalized_settings(saved)
                if isinstance(saved, dict):
                    await self._save_settings(self.settings)
            self._epoch = uuid4().hex
            self._restore_journal(await self._journal.async_load())
            self._unsub = self.hass.bus.async_listen("state_changed", self._on_state_changed)
            self._started = True
            self._started_at = monotonic()

    async def async_stop(self):
        async with self._lock:
            self._started = False
            if self._unsub is not None:
                self._unsub()
                self._unsub = None
            self._last_event.clear()
            if self._events:
                await self._journal.async_save(self._journal_snapshot())
            self._events.clear()

    async def async_configure(self, expected_revision, patch):
        """Compare-and-swap persistent config; never accept client-derived role."""
        async with self._lock:
            if expected_revision != self.settings["revision"]:
                return None
            merged = {**self.settings, **patch, "revision": expected_revision + 1}
            updated = normalized_settings(merged)
            await self._save_settings(updated)
            self.settings = updated
            retained = [
                event for event in self._events
                if updated["track_events"] and event["entity_id"].partition(".")[0] in updated["tracked_domains"]
            ]
            if len(retained) != len(self._events) or not updated["track_events"]:
                self._events.clear()
                self._events.extend(retained)
                self._epoch = uuid4().hex
                await self._journal.async_save(self._journal_snapshot())
            return deepcopy(updated)

    async def _save_settings(self, settings):
        await self._store.async_save({"schema_version": SETTINGS_SCHEMA, "settings": settings})

    def _journal_snapshot(self):
        return {"events": [{key: event[key] for key in EVENT_FIELDS} for event in self._events]}

    def _restore_journal(self, stored):
        self._events.clear()
        self._next_seq = 1
        rows = stored.get("events") if isinstance(stored, dict) else None
        if not isinstance(rows, list) or not self.settings["track_events"]:
            return
        for row in rows[-JOURNAL_SIZE:]:
            if (not isinstance(row, dict) or type(row.get("seq")) is not int
                    or not self._next_seq <= row["seq"] < (1 << 53)
                    or any(not isinstance(row.get(key), str) for key in EVENT_FIELDS[1:])):
                continue
            domain, _, name = row["entity_id"].partition(".")
            if not name or domain not in self.settings["tracked_domains"]:
                continue
            if row["kind"] not in {"changed", "unavailable", "recovered"} or row["severity"] not in {"info", "warning"}:
                continue
            self._events.append({key: row[key] for key in EVENT_FIELDS})
            self._next_seq = row["seq"] + 1

    @callback
    def _on_state_changed(self, event):
        if not self._started or not self.settings["track_events"]:
            return
        data = event.data
        entity_id = data.get("entity_id")
        if not isinstance(entity_id, str) or "." not in entity_id:
            return
        if entity_id.split(".", 1)[0] not in self.settings["tracked_domains"]:
            return
        old = data.get("old_state")
        new = data.get("new_state")
        if new is None:
            return  # Removal is not a confirmed outage.
        old_value = getattr(old, "state", None)
        new_value = getattr(new, "state", None)
        if new_value is None or old_value == new_value:
            return
        if new_value in ("unavailable", "unknown") and old_value is not None:
            kind, severity = "unavailable", "warning"
        elif old_value in ("unavailable", "unknown"):
            kind, severity = "recovered", "info"
        else:
            kind, severity = "changed", "info"
        if kind == "unavailable" and not self.settings["notify_unavailable"]:
            kind, severity = "changed", "info"
        if kind == "recovered" and not self.settings["notify_recovered"]:
            kind, severity = "changed", "info"
        now = monotonic()
        key = (entity_id, kind, new_value)
        if now - self._last_event.get(key, -1e10) < 3:
            return
        self._last_event[key] = now
        # Keep dedup map bounded too; no unbounded memory growth.
        if len(self._last_event) > 500:
            self._last_event.clear()
        fired = getattr(event, "time_fired", None)
        timestamp = fired.isoformat() if fired else datetime.now(timezone.utc).isoformat()
        self._events.append({
            "seq": self._next_seq,
            "at": timestamp,
            "entity_id": entity_id,
            "kind": kind,
            "severity": severity,
            "state": str(new_value)[:80],
        })
        self._next_seq += 1
        self._journal.async_delay_save(self._journal_snapshot, JOURNAL_SAVE_DELAY)

    def events_for(self, visible_entity_ids, limit=40, since=0):
        allowed = set(visible_entity_ids)
        return [
            deepcopy(item) for item in self._events
            if item["seq"] > since and item["entity_id"] in allowed
        ][-limit:]

    def recover_events(self, visible_entity_ids, scope, cursor, limit=40):
        """Return ordered pages or signal that the caller must discard cached state."""
        head = self._next_seq - 1
        oldest = self._events[0]["seq"] if self._events else self._next_seq
        since = cursor["seq"] if cursor is not None else oldest - 1
        reset = cursor is not None and (
            cursor["epoch"] != self._epoch or cursor["scope"] != scope
            or since < oldest - 1 or since > head
        )
        if reset:
            since = oldest - 1
        allowed = set(visible_entity_ids)
        pending = [event for event in self._events if event["seq"] > since and event["entity_id"] in allowed]
        page = pending[:limit]
        more = len(pending) > limit
        return {
            "events": deepcopy(page),
            "has_more": more,
            "reset_required": reset,
            "cursor": {"epoch": self._epoch, "scope": scope, "seq": page[-1]["seq"] if more else head},
        }

    def notifications_for(self, visible_entity_ids, limit=20):
        if not self.settings["notifications_enabled"]:
            return []
        return [
            item for item in self.events_for(visible_entity_ids, limit=250)
            if item["kind"] in ("unavailable", "recovered")
        ][-limit:]

    def uptime_seconds(self):
        return int(max(0, monotonic() - self._started_at)) if self._started_at is not None and self._started else 0
