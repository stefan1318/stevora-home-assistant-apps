"""Generate and verify metadata for both targets in the unified OS LAB feed."""
from hashlib import sha256
import json
import os
from pathlib import Path
import sys

TARGETS = {"generic_aarch64": "qcow2.xz", "rpi4_64": "img.xz"}


def asset(directory, name, download_url):
    digest = sha256()
    with (directory / name).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    size = (directory / name).stat().st_size
    if not size:
        raise ValueError(f"Empty release asset: {name}")
    return {"name": name, "size": size, "sha256": digest.hexdigest(), "url": f"{download_url}/{name}"}


def create(directory):
    repo, tag = os.environ["GITHUB_REPOSITORY"], os.environ["GITHUB_REF_NAME"]
    if tag not in {"stevora-os-lab-v1.3.0", "stevora-os-lab-v1.3.1", "stevora-os-lab-v1.3.2", "stevora-os-lab-v1.3.3"}:
        raise ValueError("Unexpected LAB release tag")
    url = f"https://github.com/{repo}/releases/download/{tag}"
    targets = {
        board: {
            "architecture": "aarch64",
            "ota": asset(directory, f"stevora-os-{board}.raucb", url),
            "image": asset(directory, f"stevora-os-{board}.{extension}", url),
        }
        for board, extension in TARGETS.items()
    }
    manifest = {
        "schema_version": 1, "tag": tag, "channel": "lab",
        "source_commit": (directory / "source-commit.txt").read_text().strip(),
        "workflow_run": f"https://github.com/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}",
        "publisher_certificate_sha256": (directory / "publisher-fingerprint.txt").read_text().strip().partition("=")[2],
        "feed": f"https://api.github.com/repos/{repo}/releases?per_page=100",
        "targets": targets,
    }
    (directory / "release-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


def verify(directory, feed_file):
    manifest = json.loads((directory / "release-manifest.json").read_text())
    feed = json.loads(feed_file.read_text())
    release = next((release for release in feed if release["tag_name"] == manifest["tag"]), None)
    if not release or not release["prerelease"] or release["draft"]:
        raise ValueError("Unified release is not visible in the LAB OTA feed")
    assets = {asset["name"]: asset for asset in release["assets"]}
    for board in TARGETS:
        for expected in manifest["targets"][board].values():
            if not isinstance(expected, dict):
                continue
            actual = assets.get(expected["name"], {})
            if (actual.get("digest") != "sha256:" + expected["sha256"]
                    or actual.get("size") != expected["size"]
                    or actual.get("browser_download_url") != expected["url"]):
                raise ValueError(f"OTA feed asset mismatch: {expected['name']}")


if __name__ == "__main__":
    operation, directory, *arguments = sys.argv[1:]
    if operation == "create":
        create(Path(directory))
    elif operation == "verify":
        verify(Path(directory), Path(arguments[0]))
    else:
        raise SystemExit(f"Unknown operation: {operation}")
