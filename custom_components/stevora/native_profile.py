"""Account-scoped preferences for the native interface."""
import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.helpers.storage import Store


def _store(hass, user_id):
    return Store(hass, 1, f"stevora.native_profile_{user_id}")


@websocket_api.websocket_command({"type": "stevora/os/v1/profile/get"})
@websocket_api.async_response
async def _get(hass, connection, msg):
    user_id = connection.user.id
    profile = await _store(hass, user_id).async_load()
    if profile is None:
        # Read the single legacy preference until the user saves a native profile.
        # The old frontend store remains owned by Core and is never written here.
        legacy = await Store(hass, 1, f"frontend.user_data_{user_id}").async_load()
        profile = legacy.get("stevora_profile") if isinstance(legacy, dict) else None
    language = profile.get("language") if isinstance(profile, dict) else None
    connection.send_result(msg["id"], {"language": language if language in ("bg", "en") else None})


@websocket_api.websocket_command({
    "type": "stevora/os/v1/profile/set",
    vol.Required("language"): vol.In(("bg", "en")),
})
@websocket_api.async_response
async def _set(hass, connection, msg):
    await _store(hass, connection.user.id).async_save({"language": msg["language"]})
    connection.send_result(msg["id"])


def register(hass):
    websocket_api.async_register_command(hass, _get)
    websocket_api.async_register_command(hass, _set)
