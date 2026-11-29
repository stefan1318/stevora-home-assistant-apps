"""STEVORA Memory Bridge for Home Assistant.

Authenticated Home Assistant WebSocket commands, administrator-only.
Reads the SAME canonical files used by the STEVORA Memory MCP add-on.
Install as /config/custom_components/stevora_memory_bridge/.
"""
from __future__ import annotations

import json
import hashlib
from pathlib import Path

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from .storage import decide_proposal

DOMAIN = "stevora_memory_bridge"
ROOT = Path("/config/stevora/memory")
FILES = {
    "knowledge_base.md", "ideas.json", "decisions.json",
    "implementation.json", "changelog.md", "sync_rules.md",
    "memory_status.json",
}
MAX_FILE = 256_000
MAX_RESULT = 40_000


def _safe_read(filename: str) -> str:
    if filename not in FILES:
        raise ValueError("File not allowed")
    if ROOT.is_symlink() or not ROOT.is_dir():
        raise ValueError("Memory directory unavailable")
    path = ROOT / filename
    if not path.is_file() or path.is_symlink() or path.stat().st_size > MAX_FILE:
        raise ValueError("Memory file unavailable")
    return path.read_text(encoding="utf-8")


def _proposals(limit: int, pending_only: bool, before: str | None) -> dict:
    folder = ROOT / "proposals"
    if ROOT.is_symlink() or folder.is_symlink() or not folder.is_dir():
        return {"proposals": [], "next_cursor": None}
    result = []
    cursor = None
    for path in sorted(folder.glob("*.json"), reverse=True):
        if before and path.name >= before:
            continue
        try:
            if path.is_symlink() or not path.is_file() or path.stat().st_size > 16_000:
                continue
            raw = path.read_bytes()
            record = json.loads(raw)
            if not isinstance(record, dict) or record.get("id") != path.stem:
                continue
            if pending_only and record.get("status") != "pending_review":
                continue
            if len(result) == limit:
                return {"proposals": result, "next_cursor": cursor}
            item = {key: record.get(key) for key in (
                "id", "category", "title", "details", "source", "status", "created_at",
            )}
            item["revision"] = hashlib.sha256(raw).hexdigest()
            result.append(item)
            cursor = path.name
        except (OSError, ValueError, TypeError):
            continue
    return {"proposals": result, "next_cursor": None}


@websocket_api.websocket_command({
    vol.Required("type"): "stevora_memory/read",
    vol.Required("filename"): vol.In(FILES),
})
@websocket_api.async_response
async def ws_read(hass: HomeAssistant, connection, msg):
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Admin required")
        return
    try:
        value = await hass.async_add_executor_job(_safe_read, msg["filename"])
        connection.send_result(msg["id"], {"filename": msg["filename"], "content": value[:MAX_RESULT], "truncated": len(value) > MAX_RESULT})
    except (OSError, ValueError, UnicodeError) as exc:
        connection.send_error(msg["id"], "memory_unavailable", str(exc))


@websocket_api.websocket_command({
    vol.Required("type"): "stevora_memory/search",
    vol.Required("query"): vol.All(cv.string, vol.Length(min=1, max=200)),
})
@websocket_api.async_response
async def ws_search(hass: HomeAssistant, connection, msg):
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Admin required")
        return

    def search():
        query = msg["query"].casefold()
        hits = []
        for filename in sorted(FILES):
            try:
                content = _safe_read(filename)
            except (OSError, ValueError, UnicodeError):
                continue
            for index, line in enumerate(content.splitlines(), 1):
                match = line.casefold().find(query)
                if match >= 0:
                    start = max(0, match - 80)
                    excerpt = ("…" if start else "") + line[start:start + 500]
                    hits.append({"file": filename, "line": index, "text": excerpt})
                    if len(hits) >= 50:
                        return hits
        return hits

    connection.send_result(msg["id"], {"results": await hass.async_add_executor_job(search)})


@websocket_api.websocket_command({
    vol.Required("type"): "stevora_memory/proposals",
    vol.Optional("limit", default=20): vol.All(vol.Coerce(int), vol.Range(min=1, max=30)),
    vol.Optional("pending_only", default=False): bool,
    vol.Optional("before"): vol.Match(r"^[a-zA-Z0-9_-]{8,100}\.json$"),
})
@websocket_api.async_response
async def ws_proposals(hass: HomeAssistant, connection, msg):
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Admin required")
        return
    result = await hass.async_add_executor_job(
        _proposals, msg["limit"], msg["pending_only"], msg.get("before"),
    )
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({
    vol.Required("type"): "stevora_memory/health",
})
@websocket_api.async_response
async def ws_health(hass: HomeAssistant, connection, msg):
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Admin required")
        return

    def check():
        accessible = ROOT.is_dir() and not ROOT.is_symlink()
        files = []
        if accessible:
            for name in sorted(FILES):
                path = ROOT / name
                if path.is_file() and not path.is_symlink() and path.stat().st_size <= MAX_FILE:
                    files.append(name)
        return {"bridge": "ready", "storage_available": accessible, "files": files,
                "read_only": False, "api_version": 1, "proposal_pagination": True}

    connection.send_result(msg["id"], await hass.async_add_executor_job(check))


@websocket_api.websocket_command({
    vol.Required("type"): "stevora_memory/decide",
    vol.Required("proposal_id"): vol.All(cv.string, vol.Length(min=8, max=100)),
    vol.Required("action"): vol.In(("approve", "reject")),
    vol.Required("revision"): vol.All(cv.string, vol.Length(min=64, max=64)),
})
@websocket_api.async_response
async def ws_decide(hass: HomeAssistant, connection, msg):
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Admin required")
        return
    try:
        result = await hass.async_add_executor_job(
            decide_proposal, msg["proposal_id"], msg["action"],
            connection.user.id, msg["revision"],
        )
        connection.send_result(msg["id"], result)
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as exc:
        connection.send_error(msg["id"], "memory_decision_failed", str(exc))


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    websocket_api.async_register_command(hass, ws_decide)
    websocket_api.async_register_command(hass, ws_health)
    websocket_api.async_register_command(hass, ws_read)
    websocket_api.async_register_command(hass, ws_search)
    websocket_api.async_register_command(hass, ws_proposals)
    return True
