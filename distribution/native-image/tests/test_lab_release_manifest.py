"""Verify the publication contract without credentials or network access."""
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "lab-release-manifest.py"
SPEC = importlib.util.spec_from_file_location("stevora_lab_release_manifest", SCRIPT)
LAB = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(LAB)


class LabReleaseManifestTests(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.directory = Path(work.name)
        self.feed_path = self.directory / "feed.json"
        (self.directory / "source-commit.txt").write_text("a" * 40)
        (self.directory / "publisher-fingerprint.txt").write_text("SHA256 Fingerprint=AA")
        for board, extension in LAB.TARGETS.items():
            for kind in ("raucb", extension):
                (self.directory / f"stevora-os-{board}.{kind}").write_bytes(f"{board}.{kind}".encode())
        env = {
            "GITHUB_REPOSITORY": "stefan1318/stevora-home-assistant-apps",
            "GITHUB_REF_NAME": "stevora-os-lab-v1.3.0",
            "GITHUB_RUN_ID": "123",
        }
        with patch.dict("os.environ", env):
            LAB.create(self.directory)
        self.manifest = json.loads((self.directory / "release-manifest.json").read_text())
        self.assets = [
            {"name": item["name"], "size": item["size"], "digest": "sha256:" + item["sha256"],
             "browser_download_url": item["url"]}
            for target in self.manifest["targets"].values() for item in (target["ota"], target["image"])
        ]
        self.release = {"tag_name": self.manifest["tag"], "prerelease": True, "draft": False, "assets": self.assets}

    def verify(self):
        self.feed_path.write_text(json.dumps([self.release]))
        LAB.verify(self.directory, self.feed_path)

    def test_published_lab_release_contains_both_targets(self):
        self.assertEqual(set(self.manifest["targets"]), {"generic_aarch64", "rpi4_64"})
        self.assertTrue(all(target["architecture"] == "aarch64"
                            for target in self.manifest["targets"].values()))
        self.verify()

    def test_draft_and_stable_release_are_rejected(self):
        self.release["draft"] = True
        with self.assertRaisesRegex(ValueError, "not visible"):
            self.verify()
        self.release["draft"] = False
        self.release["prerelease"] = False
        with self.assertRaisesRegex(ValueError, "not visible"):
            self.verify()

    def test_wrong_digest_wrong_url_or_missing_target_are_rejected(self):
        for key, wrong in (("digest", "sha256:wrong"), ("browser_download_url", "https://example.invalid")):
            with self.subTest(key=key):
                good = self.assets[0][key]
                self.assets[0][key] = wrong
                with self.assertRaisesRegex(ValueError, "asset mismatch"):
                    self.verify()
                self.assets[0][key] = good
        self.assets.pop()
        with self.assertRaisesRegex(ValueError, "asset mismatch"):
            self.verify()
