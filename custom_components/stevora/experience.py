"""Generate a declarative Next-Gen navigation snapshot from scoped discovery."""
from collections import defaultdict
from hashlib import sha256
import json

BOOTSTRAP_COMMAND = "stevora/os/v2/experience"
SCHEMA_VERSION = 2


def build_experience(catalog):
    """Describe the pages a client may render for this catalog and installation."""
    categories = defaultdict(list)
    for system in catalog["systems"]:
        categories[system["category"]].append(system)

    pages = []
    for category, systems in sorted(categories.items()):
        capability_ids = sorted({
            capability_id
            for system in systems
            for capability_id in system["capability_ids"]
        })
        if capability_ids:
            pages.append({
                "id": f"category:{category}",
                "template": "capability_grid",
                "category": category,
                "labels": systems[0]["labels"],
                "capability_ids": capability_ids,
            })

    payload = {
        "schema_version": SCHEMA_VERSION,
        "installation_id": catalog["installation_id"],
        "language": catalog["language"],
        "rooms": catalog["rooms"],
        "devices": catalog["devices"],
        "capabilities": catalog["capabilities"],
        "systems": catalog["systems"],
        "navigation": pages,
    }
    if "management" in catalog:
        payload["management"] = catalog["management"]

    payload["revision"] = sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    return payload
