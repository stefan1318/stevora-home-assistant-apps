# STEVORA OS 1.1.1 LAB — Accepted development baseline

**Acceptance date:** 2026-11-28  
**Status:** ACCEPTED DEVELOPMENT BASELINE (not Production Stable)  
**Acceptance evidence:** 46/46 user-executed acceptance checks PASS; 0 FAIL; 0 pending.  
**Immutable release tag:** `stevora-os-lab-v1.1.1`  
**Release source commit:** `d3d59acc4a6f289360ee9c111bd5723c6c45763a`  
**Canonical unified release run:** https://github.com/stefan1318/stevora-home-assistant-apps/actions/runs/46154895416  
**Published release:** https://github.com/stefan1318/stevora-home-assistant-apps/releases/tag/stevora-os-lab-v1.1.1

## Decision / Решение

On 28 November 2026, the project owner accepted STEVORA OS 1.1.1 LAB as the **primary functional and distribution baseline** for all subsequent STEVORA OS work. This release must remain reproducible and is the known-good target for regression comparison and recovery. No older Dev builds or independent installation packages shall silently replace this baseline.

All future features, corrections, maintenance, integration work, UI changes and security fixes are **versioned upgrades to this accepted baseline**, not standalone replacement installations. Preserve installed data, Home Assistant configuration, room/device mappings and permissions, OTA publisher trust and RAUC A/B rollback semantics.

## Required unified delivery path / Единен път за доставка

1. Base new work on the accepted source commit/tag (or on its explicitly approved successor). Develop through branches and reviewed PRs; do not mutate the accepted tag or overwrite its release assets.
2. Keep the existing unified pipeline `.github/workflows/stevora-os-release.yml` as the reference model, including UTM generic ARM64 and Raspberry Pi 4 image builds, source/regression checks, release publisher certificate embedding, RAUC bundle signing/verification, checksums and GitHub Release publishing. Expand targets only after their own build/boot validation.
3. Publish each successor with a **new, increasing version tag** and matching release assets (`stevora-os-generic_aarch64.raucb`, `stevora-os-rpi4_64.raucb`, and `SHA256SUMS.txt`). Preserve the separation between LAB prereleases (`stevora-os-lab-vX.Y.Z`) and formally approved Stable releases (`stevora-os-vX.Y.Z`).
4. Deliver upgrades to already installed systems through the same authenticated STEVORA Update Center / signed RAUC OTA mechanism: automatic feed discovery, device-appropriate bundle, checksum and publisher signature validation, explicit administrator approval before installation, inactive-slot install, reboot and post-boot health verification.
5. Keep the long-lived publisher private key exclusively in approved protected secrets. Do **not** rotate or replace the production publisher identity inadvertently; never commit secrets. Require compatible embedded trust before offering an OTA update.
6. Each successor must pass all **46 accepted functional checks** as regression gates and additional tests for any new features, migration, authorisation, clean install, interrupted update, backup and rollback. Preserve BG/EN, native Adaptive UI, no hardcoded rooms/entities, and the permanent policy of **never controlling backlight entities**.
7. Mobile applications (iOS and Android) shall remain aligned with the STEVORA capability/API contract, user roles and the same release baseline; their own build/distribution paths remain distinct as appropriate.
8. No upgrades of the user's live instance, merges to `main`, promotions to Stable, publisher-key changes, or destructive migrations without explicit authorization.

## Recorded acceptance / Записани приемателни резултати

| Area / Област | Passed |
| --- | ---: |
| OTA and system stability | 7/7 |
| Adaptive Capability UI Engine Phase 1 + 2 | 8/8 |
| Climate / thermostat | 6/6 |
| Lighting / icon editor | 6/6 |
| Administration / system settings | 7/7 |
| iOS / Android interoperability | 6/6 |
| Security / backup / rollback | 6/6 |
| **Total** | **46/46** |

User confirmed a successful real upgrade from `stevora-os-lab-v1.0.2` to `stevora-os-lab-v1.1.1`, persistence across normal restarts, retained integrations/devices/settings, correct release feed, RAUC good booted slot and working System Manager. Rollback acceptance was reported for an isolated test VM.

**Scope note:** This is a user-reported functional acceptance for the tested UTM environment, not independent certification or blanket hardware support. The unified run's UTM HTTP boot smoke job was skipped, and the Raspberry Pi 4 image build did not verify physical hardware boot. Preserve those remaining verification requirements before Stable promotion.

## Next successor / Следващ кандидат

Proposed `1.2.0 LAB` (then `1.2.0 RC.1` subject to review): Update Center progress and manual Check Now, last check/error details, OTA recovery hardening, end-to-end boot/rollback CI and cross-platform regression coverage. These are **proposals**, not implemented changes.

This document records the approved baseline; it does not itself install or release an update.
