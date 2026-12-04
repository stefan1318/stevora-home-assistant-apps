"""Regression tests: STEVORA first-boot hook must never corrupt upstream Bash."""
import importlib.util
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

HELPER = Path(__file__).resolve().parents[1] / "scripts" / "patch-data-partition.py"
SPEC = importlib.util.spec_from_file_location("stevora_data_patch", HELPER)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

BASE = """#!/usr/bin/env bash
set -e
data_dir=/tmp/stevora-test-data
sudo mount -o loop /tmp/data.ext4 "$data_dir"
docker exec test sh /build/dind-import-containers.sh
sudo umount "DOLLAR{data_dir}"
trap - ERR EXIT
""".replace("DOLLAR", chr(36))

class TestDataImagePatch(unittest.TestCase):
    def test_inserts_once_and_preserves_valid_shell(self):
        with tempfile.TemporaryDirectory() as tmp:
            filename = Path(tmp) / "create-data-partition.sh"
            filename.write_text(BASE)
            MODULE.patch(filename)
            patched = filename.read_text()
            self.assertEqual(patched.count(MODULE.MARKER), 1)
            self.assertEqual(patched.count(MODULE.PINNED_UNMOUNT), 1)
            self.assertIn("native_bootstrap: true", patched)
            configuration = MODULE.HOOK.split("<<'STEVORA_NATIVE_CONFIGURATION'\n")[1].splitlines()
            self.assertNotIn("http:", configuration)
            store = MODULE.HOOK.split("<<'STEVORA_HTTP_STORE'\n")[1].splitlines()[0]
            self.assertEqual(json.loads(store), {
                "version": 1, "minor_version": 1, "key": "http",
                "data": {"server_port": 8123},
            })
            self.assertIn("stevora-custom-components/stevora", patched)
            subprocess.run(["bash", "-n", str(filename)], check=True)
            with self.assertRaisesRegex(ValueError, "already installed"):
                MODULE.patch(filename)

    def test_imports_pinned_full_core_and_seeds_supervisor(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            script = directory / "create-data-partition.sh"
            script.write_text(BASE.replace("set -e", f"set -e\n{MODULE.DATA_CAPACITY}"))
            makefile = directory / "hassio.mk"
            makefile.write_text(f"curl -fsS https://example.test/version.json | {MODULE.LANDING_PAGE}\n")
            MODULE.patch(script, makefile)
            self.assertIn(f'.core = "{MODULE.CORE_VERSION}"', makefile.read_text())
            self.assertNotIn(MODULE.LANDING_PAGE, makefile.read_text())
            patched = script.read_text()
            self.assertIn('truncate --size="12288M"', patched)
            self.assertIn('version: .core, port: 8123, ssl: false', patched)
            subprocess.run(["bash", "-n", str(script)], check=True)

    def test_refuses_unknown_upstream_layout(self):
        with tempfile.TemporaryDirectory() as tmp:
            filename = Path(tmp) / "create-data-partition.sh"
            filename.write_text("#!/bin/bash\nsudo umount /mnt/data\n")
            before = filename.read_text()
            with self.assertRaisesRegex(ValueError, "anchor mismatch"):
                MODULE.patch(filename)
            self.assertEqual(filename.read_text(), before)

    def test_preserves_original_bytes_outside_hook(self):
        with tempfile.TemporaryDirectory() as tmp:
            filename = Path(tmp) / "create-data-partition.sh"
            filename.write_text(BASE)
            MODULE.patch(filename)
            expected = BASE.replace(MODULE.PINNED_UNMOUNT, MODULE.HOOK + MODULE.PINNED_UNMOUNT)
            self.assertEqual(filename.read_text(), expected)

if __name__ == "__main__":
    unittest.main()
