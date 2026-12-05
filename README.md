# STEVORA Ecosystem — OS & Home Assistant platform

> **Документация към 6 декември 2026 г. / Documentation snapshot: 2026-12-06.** This repository is a development workspace, **not proof of a released, tested STEVORA OS image**.

**STEVORA Ecosystem = STEVORA OS + native Android + native iOS.** STEVORA OS is the intended source of truth for homes, rooms, devices, capabilities, permissions, localization and assistant availability. Universal Integration, Manifest, Home Panel 7.1.1, Home Hub, Frontend and People & Presence are **internal OS subsystems**, not separately sold/installable end-user products. Hey Stevora is an embedded OS/mobile feature target, not a separately shipped assistant.

## What is actually in this repository?

- **`main`** contains the Home Assistant Apps repository metadata (`repository.yaml`), `stevora_memory_mcp/`, `stevora_memory_bridge/`, `sync_bridge/` and existing documentation. The MCP app provides **read-only, unauthenticated local project-memory access**; do not expose its port publicly.
- **Development branches / open PRs** contain work on native OS images, the Universal Integration, Adaptive Capability UI, admin tools, home discovery and Premium UI. These changes are **not automatically present on `main`**, production-approved or released.
- Representative ongoing work: [Adaptive Phase 1 PR #35](https://github.com/stefan1318/stevora-home-assistant-apps/pull/35), [ARM64 UTM Phase 1+2 PR #37](https://github.com/stefan1318/stevora-home-assistant-apps/pull/37), and [Premium UI 2.0 PR #67](https://github.com/stefan1318/stevora-home-assistant-apps/pull/67). Many later PRs are stacked on unmerged branches; review their **base branch** before testing.

## Documentation / Wiki

- [Wiki home](docs/wiki/Home.md) · [Native Wiki publishing guide](docs/wiki/PUBLISHING.md) · [Architecture & contracts](docs/wiki/Architecture.md)
- [Install, build & verify](docs/wiki/Install-and-Build.md) · [Release, privacy & troubleshooting](docs/wiki/Release-Security-Troubleshooting.md)
- [Repository documentation](docs/) · [Agent development rules](AGENTS.md)
- [GitHub Actions](https://github.com/stefan1318/stevora-home-assistant-apps/actions) · [Pull requests](https://github.com/stefan1318/stevora-home-assistant-apps/pulls) · [Repository files](.)

The Markdown pages under `docs/wiki/` are **versioned wiki-ready source pages**. GitHub's separate native Wiki repository is not modified by these files.

## Installation paths (do not mix them)

**Home Assistant Apps (current `main`):** Add this repository URL under Home Assistant Settings → Apps → Install app → Repositories if you specifically need a supported app from this repo. Review each app's README and its exposure/security requirements before installing. The MCP app is local, read-only and has no authentication; **never publish its listener to the Internet**.

**STEVORA OS image / Universal Integration:** use only the exact build artifact, commit, test instructions and rollback procedure in the relevant development PR or approved release. Do **not** assume an OS image can be installed from `main`; never install an experimental artifact on a production Home Assistant host without explicit approval and a tested backup restore.

## Product rules

- No hardcoded homes, server addresses, secrets, entities or customer devices; dynamic discovery and per-home/per-user isolation.
- BG/EN localization, permission-scoped actions, accurate availability and preserved manual mappings.
- **Backlights (policy updated 2026-12-03/04):** where verified by the HA device/registry link or explicit admin association, a backlight is an additional capability under its physical parent device, **not an independent dashboard tile**. Uncertain associations stay in diagnostics for manual review. Older blanket prohibitions in historical documents are superseded by the newer [OS policy in active development](https://github.com/stefan1318/stevora-home-assistant-apps/blob/codex/unified-premium-ui-2/STEVORA_ECOSYSTEM_POLICY.md).
- Signed updates, A/B rollback, one-time onboarding and native mobile contract parity are **release requirements**, not proof of completed/field-tested features.

## Related repositories

| Component | Repository |
| --- | --- |
| Android (native client) | [Ha_android](https://github.com/stefan1318/Ha_android) |
| iOS (current product development, private) | [stevora-ios-private](https://github.com/stefan1318/stevora-ios-private) |
| iOS (legacy/compatibility work) | [HA_iOS](https://github.com/stefan1318/HA_iOS) |
| Owner-only project sync (private) | [stevora-memory-sync](https://github.com/stefan1318/stevora-memory-sync) |

**English summary:** This is the STEVORA OS engineering/HA Apps repository. The default branch primarily contains HA Apps and memory tooling; OS, Adaptive UI and unified release changes are under review on separate branches. Consult the linked wiki and PR-specific build evidence before using artifacts. No source tree or green CI run alone constitutes a production release.
