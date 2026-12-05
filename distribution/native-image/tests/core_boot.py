"""Verify the installed Core behind a disposable VM gateway."""
import json
import secrets
import sys
import time
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from websockets.exceptions import ConnectionClosed, InvalidHandshake
from websockets.sync.client import connect

origin = sys.argv[1]
client_id = origin + "/"


def request(path, data=None, *, form=False, timeout=5):
    headers = {"Content-Type": "application/x-www-form-urlencoded" if form else "application/json"}
    payload = None if data is None else (
        urlencode(data) if form else json.dumps(data)
    ).encode()
    with urlopen(Request(origin + path, data=payload, headers=headers), timeout=timeout) as response:
        return json.load(response)


def wait_until(check, timeout):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            if check():
                return
        except (URLError, OSError, ValueError):
            pass
        time.sleep(3)
    raise RuntimeError(f"Timed out waiting for {check.__name__}")


def onboarding_ready():
    rows = request("/api/onboarding")
    return isinstance(rows, list) and any(
        item["step"] == "user" and not item["done"] for item in rows
    )


def receive(socket):
    return json.loads(socket.recv(timeout=10))


def authenticated():
    socket = connect(origin.replace("http://", "ws://", 1) + "/api/websocket", open_timeout=5)
    assert receive(socket)["type"] == "auth_required"
    socket.send(json.dumps({"type": "auth", "access_token": token}))
    assert receive(socket)["type"] == "auth_ok"
    return socket


def command(socket, id_, type_, **fields):
    socket.send(json.dumps({"id": id_, "type": type_, **fields}))
    result = receive(socket)
    assert result.get("id") == id_ and result.get("success"), result
    return result["result"]


def stable(socket, id_):
    result = command(socket, id_, "http/config")
    assert result["active_config_type"] == "stable", result
    assert result["stable"]["server_port"] == 8123, result
    assert result["pending"] is None and result["revert_at"] is None, result


def restarted_core_ready():
    try:
        with authenticated() as socket:
            stable(socket, 1)
            config = command(socket, 2, "get_config")
            return config["state"] == "RUNNING" and not config["recovery_mode"] and not config["safe_mode"]
    except (OSError, EOFError, InvalidHandshake, ConnectionClosed):
        return False


wait_until(onboarding_ready, 1050)
# Owner creation hashes a password on an emulated CPU. Submit once because a
# client-side timeout does not tell us whether Core created the owner.
owner = request("/api/onboarding/users", {
    "client_id": client_id, "name": "VM regression", "username": "vm-regression",
    "password": secrets.token_urlsafe(32), "language": "en",
}, timeout=90)
token = request("/auth/token", {
    "grant_type": "authorization_code", "code": owner["auth_code"], "client_id": client_id,
}, form=True)["access_token"]
with authenticated() as socket:
    stable(socket, 1)
print("Clean boot: stable 8123, no pending HTTP trial.", flush=True)
# Probe over the same WS throughout the rollback window. Any Core restart
# or loss of the gateway fails, including a restart followed by fast recovery.
with authenticated() as socket:
    for id_ in range(1, 63):
        time.sleep(5)
        stable(socket, id_)
    socket.send(json.dumps({
        "id": 63, "type": "call_service", "domain": "homeassistant", "service": "restart",
    }))
    try:
        while True:
            receive(socket)
    except (EOFError, ConnectionClosed):
        pass
wait_until(restarted_core_ready, 240)
print("Core remained stable for 310 seconds and recovered after explicit restart.", flush=True)
