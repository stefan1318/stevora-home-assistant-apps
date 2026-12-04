#!/usr/bin/env python3
"""Integrate the STEVORA adapter into a pinned upstream HAOS data image.

Operates on the *build checkout* only, never on an installed HAOS disk.
Avoid nested heredocs in Bash: all upstream patching and invariants live here.
"""
from __future__ import annotations

import argparse
from pathlib import Path

PINNED_UNMOUNT = 'sudo umount "' + chr(36) + '{data_dir}"'
CORE_VERSION = "2026.12.0"
LANDING_PAGE = """jq '.core = "landingpage"'"""
DATA_CAPACITY = 'truncate --size="1280M" "${data_img}"'
MARKER = "# STEVORA native integrated first-boot adapter"
HOOK = """# STEVORA native integrated first-boot adapter.
# The source checkout is mounted by scripts/enter.sh at /build, not the DinD
# container's /build. This executes on the outer Buildroot build container.
stevora_adapter="/build/buildroot-external/stevora-custom-components/stevora"
if [ ! -f "$stevora_adapter/manifest.json" ]; then
  echo "STEVORA native adapter missing from build checkout" >&2
  exit 1
fi
sudo touch "$data_dir/stevora-native-image"
sudo install -d "$data_dir/supervisor/homeassistant/custom_components"
sudo cp -a "$stevora_adapter" "$data_dir/supervisor/homeassistant/custom_components/stevora"
# Supervisor loads this file before reserving Core's host port.
if [ ! -e "$data_dir/supervisor/homeassistant.json" ]; then
  supervisor_config=$(jq -e '{version: .core, port: 8123, ssl: false}' "$build_dir/version.json")
  sudo install -m 0600 /dev/null "$data_dir/supervisor/homeassistant.json"
  printf '%s\\n' "$supervisor_config" | sudo tee "$data_dir/supervisor/homeassistant.json" > /dev/null
fi
# A user-restored HA config remains authoritative; only first boot is seeded.
if [ ! -e "$data_dir/supervisor/homeassistant/configuration.yaml" ]; then
  sudo tee "$data_dir/supervisor/homeassistant/configuration.yaml" > /dev/null <<'STEVORA_NATIVE_CONFIGURATION'
default_config:
stevora:
  native_bootstrap: true
STEVORA_NATIVE_CONFIGURATION
  # Core 2026.8+ migrates the original HTTP store to its stable slot.
  # A YAML http: block instead stages a trial with a five-minute rollback.
  if [ ! -e "$data_dir/supervisor/homeassistant/.storage/http" ]; then
    sudo install -d -m 0700 "$data_dir/supervisor/homeassistant/.storage"
    sudo tee "$data_dir/supervisor/homeassistant/.storage/http" > /dev/null <<'STEVORA_HTTP_STORE'
{"version":1,"minor_version":1,"key":"http","data":{"server_port":8123}}
STEVORA_HTTP_STORE
    sudo chmod 0600 "$data_dir/supervisor/homeassistant/.storage/http"
  fi
fi

"""

def patch(path: Path, makefile: Path | None = None) -> None:
    original = path.read_text(encoding="utf-8")
    if MARKER in original:
        raise ValueError("STEVORA data-image hook is already installed")
    if original.count(PINNED_UNMOUNT) != 1:
        raise ValueError("Unsupported upstream create-data-partition.sh: unmount anchor mismatch")
    if "docker exec" not in original or "sudo mount -o loop" not in original:
        raise ValueError("Unsupported upstream image layout; refusing mutation")
    patched = original.replace(PINNED_UNMOUNT, HOOK + PINNED_UNMOUNT)
    if patched.count(MARKER) != 1 or patched.count(PINNED_UNMOUNT) != 1:
        raise ValueError("Invalid patched image creator")
    if makefile is not None:
        recipe = makefile.read_text(encoding="utf-8")
        if recipe.count(LANDING_PAGE) != 1 or patched.count(DATA_CAPACITY) != 1:
            raise ValueError("Unsupported HAOS Core import recipe or data-image capacity")
        # Stock landingpage binds 80. The pinned real Core can bootstrap on 8123.
        recipe = recipe.replace(LANDING_PAGE, f"""jq '.core = "{CORE_VERSION}"'""")
        recipe = recipe.replace(
            '# Deploy only landing page for "core" by setting version to "landingpage"',
            '# Deploy the pinned Core in the image so port 80 is reserved for STEVORA.',
        )
        # Docker needs room for both compressed layers and extracted snapshots.
        # The upstream recipe shrinks the sparse filesystem after the import.
        patched = patched.replace(DATA_CAPACITY, DATA_CAPACITY.replace("1280M", "12288M"))
        makefile.write_text(recipe, encoding="utf-8")
    path.write_text(patched, encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path, help="Pinned upstream HAOS create-data-partition.sh")
    parser.add_argument("makefile", type=Path, help="Pinned upstream HAOS hassio.mk")
    args = parser.parse_args()
    patch(args.source, args.makefile)
    print("STEVORA first-boot data-image hook installed in build checkout")
