"""Generate a declarative Next-Gen navigation snapshot from scoped discovery."""
from collections import defaultdict
from hashlib import sha256
import json

BOOTSTRAP_COMMAND = "stevora/os/v2/experience"
SCHEMA_VERSION = 2


def accepts_schema(request, version):
    """Apply the exact version and list of supported versions when supplied."""
    return request.get("schema_version", version) == version and version in request.get(
        "supported_schema_versions", (version,),
    )


def climate_topology(catalog):
    """Describe independent controls and explicitly grouped heat-pump zones."""
    capabilities = {item["id"]: item for item in catalog["capabilities"]}
    installations = []
    for system in catalog["systems"]:
        category = system["category"]
        if category not in {"climate", "heat_pump"}:
            continue
        members = [capabilities[capability_id] for capability_id in system["capability_ids"]]
        members = [item for item in members if not (item["diagnostic"] or item["configuration"])]
        explicit_group = system["id"].startswith(f"{category}:group:")
        observations = [item for item in members if item["semantic_type"] == "sensor"
                        and item["device_class"] in {"temperature", "humidity"}]
        controllers = [item for item in members if item["semantic_type"] == "climate"]
        zones = []
        covered = set()
        for controller in controllers:
            # Even in a shared heat-pump system, controllers retain separate
            # IDs and actions. A sensor is associated only through the same
            # physical device, or through an explicitly configured group/area.
            related = [item for item in observations if item["area_id"] == controller["area_id"]
                       and (item["device_id"] == controller["device_id"]
                            or (explicit_group and item["area_id"] != "__stevora_unassigned__"))]
            covered.update(item["id"] for item in related)
            zones.append({
                "id": controller["id"],
                "area_id": controller["area_id"],
                "controller_id": controller["id"],
                "observation_ids": [item["id"] for item in related],
            })
        separate = defaultdict(list)
        for item in observations:
            if item["id"] not in covered:
                separate[(item["area_id"], item["device_id"])].append(item["id"])
        for (area_id, _device_id), ids in sorted(separate.items()):
            zones.append({"id": ids[0], "area_id": area_id, "observation_ids": ids})

        system_ids = [item["id"] for item in members if item["semantic_type"] == "water_heater"]
        if zones or system_ids:
            installations.append({
                "id": system["id"],
                "category": category,
                "system_capability_ids": system_ids,
                "zones": zones,
            })
    return installations


def build_manifest_v2(projection, catalog, role):
    """Combine the permission-scoped projection with the matching experience."""
    if projection["installation_id"] != catalog["installation_id"]:
        raise ValueError("Cannot combine different installations")
    view = build_experience(catalog)
    return {
        **projection,
        "schema_version": "2.0",
        "experience_revision": view["revision"],
        "devices": view["devices"],
        "capability_catalog": view["capabilities"],
        "navigation": view["navigation"],
        "climate": view["climate"],
        "account_role": role,
    }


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
        "climate": climate_topology(catalog),
    }
    if "management" in catalog:
        payload["management"] = catalog["management"]

    payload["revision"] = sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    return payload
