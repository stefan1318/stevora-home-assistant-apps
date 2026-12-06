"""Regression gates for signed LAB 1.3.3 release metadata and both OTA targets.

Pure unit tests: no certificates, GitHub credentials, signing keys or network.
"""
from __future__ import annotations

import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[3]
MODULE_FILE = ROOT / "distribution/native-image/scripts/lab-release-manifest.py"
SPEC = importlib.util.spec_from_file_location("stevora_lab_release_manifest", MODULE_FILE)
assert SPEC is not None and SPEC.loader is not None
release_manifest = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release_manifest)


class LabRelease133Tests(unittest.TestCase):
    def _fixtures(self, directory: Path) -> None:
        (directory / "source-commit.txt").write_text("a" * 40 + "\n")
        (directory / "publisher-fingerprint.txt").write_text("sha256 Fingerprint=AA:BB:CC\n")
        for board, extension in release_manifest.TARGETS.items():
            (directory / f"stevora-os-{board}.raucb").write_bytes(
                f"RAUC test fixture for {board}".encode()
            )
            (directory / f"stevora-os-{board}.{extension}").write_bytes(
                f"image test fixture for {board}".encode()
            )

    def _environment(self, tag: str):
        return patch.dict(os.environ, {
            "GITHUB_REPOSITORY": "stefan1318/stevora-home-assistant-apps",
            "GITHUB_REF_NAME": tag,
            "GITHUB_RUN_ID": "123456789",
        })

    def test_lab_133_includes_both_images_and_signed_bundle_metadata(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            directory = Path(temp_dir)
            self._fixtures(directory)
            with self._environment("stevora-os-lab-v1.3.3"):
                release_manifest.create(directory)
            manifest = json.loads((directory / "release-manifest.json").read_text())
            self.assertEqual(manifest["tag"], "stevora-os-lab-v1.3.3")
            self.assertEqual(manifest["channel"], "lab")
            self.assertEqual(manifest["source_commit"], "a" * 40)
            self.assertEqual(set(manifest["targets"]), {"rpi4_64", "generic_aarch64"})
            for board, extension in release_manifest.TARGETS.items():
                target = manifest["targets"][board]
                self.assertEqual(target["architecture"], "aarch64")
                self.assertEqual(target["ota"]["name"], f"stevora-os-{board}.raucb")
                self.assertEqual(target["image"]["name"], f"stevora-os-{board}.{extension}")
                self.assertEqual(len(target["ota"]["sha256"]), 64)
                self.assertEqual(len(target["image"]["sha256"]), 64)
            self.assertEqual(manifest["publisher_certificate_sha256"], "AA:BB:CC")

    def test_lab_133_feed_requires_matching_both_boards_and_checksums(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            directory = Path(temp_dir)
            self._fixtures(directory)
            with self._environment("stevora-os-lab-v1.3.3"):
                release_manifest.create(directory)
            manifest = json.loads((directory / "release-manifest.json").read_text())
            assets = [
                {
                    "name": item["name"],
                    "size": item["size"],
                    "digest": "sha256:" + item["sha256"],
                    "browser_download_url": item["url"],
                }
                for target in manifest["targets"].values()
                for item in (target["ota"], target["image"])
            ]
            feed = [{
                "tag_name": manifest["tag"],
                "prerelease": True,
                "draft": False,
                "assets": assets,
            }]
            feed_file = directory / "feed.json"
            feed_file.write_text(json.dumps(feed))
            release_manifest.verify(directory, feed_file)

            # A published bundle with a different digest MUST NOT pass OTA feed checks.
            assets[0]["digest"] = "sha256:" + "0" * 64
            feed_file.write_text(json.dumps(feed))
            with self.assertRaisesRegex(ValueError, "OTA feed asset mismatch"):
                release_manifest.verify(directory, feed_file)

    def test_unapproved_lab_version_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            directory = Path(temp_dir)
            self._fixtures(directory)
            with self._environment("stevora-os-lab-v1.3.4"):
                with self.assertRaisesRegex(ValueError, "Unexpected LAB release tag"):
                    release_manifest.create(directory)


if __name__ == "__main__":
    unittest.main()
