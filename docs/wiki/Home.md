# STEVORA OS — Wiki / Начало

**Snapshot: 2026-12-06.** This documentation describes the repository's verified branch boundaries and approved product direction; do not treat roadmap statements as shipped features.

## Navigation

- [Architecture and cross-platform contracts](Architecture.md)
- [Installation, development and test builds](Install-and-Build.md)
- [Release gates, security, troubleshooting](Release-Security-Troubleshooting.md)
- [README](../../README.md) · [GitHub Actions](https://github.com/stefan1318/stevora-home-assistant-apps/actions) · [PRs](https://github.com/stefan1318/stevora-home-assistant-apps/pulls)

## Product map

**Customer-facing products:** (1) STEVORA OS, (2) STEVORA Android, (3) STEVORA iOS. The OS owns common capability and access policy; Android/iOS are native clients. OS internal modules include Core, Universal Integration, Manifest, Home Panel 7.1.1 Premium, Home Hub, Frontend and People & Presence. Hey Stevora is embedded assistant functionality and requires actual configured provider availability.

## Source of truth and development status

The default `main` tree is the Home Assistant Apps/memory-tools repository, **not** a consolidated signed STEVORA OS 1.0 release. Newer OS assets and APIs live in development branches and stacked PRs. Open PRs are review candidates, not proof of merged functionality. Examples: [#35](https://github.com/stefan1318/stevora-home-assistant-apps/pull/35), [#37](https://github.com/stefan1318/stevora-home-assistant-apps/pull/37), [#67](https://github.com/stefan1318/stevora-home-assistant-apps/pull/67).

Never describe an ARM64 UEFI smoke-test as an accepted physical Raspberry Pi / UTM / device test. Pair each claim with commit, artifact and acceptance evidence.

## Support matrix

Home Assistant direct adapters, `/stevora` and earlier Panel/Hub test packages are **migration/test paths**. The intended primary native OS interface is `/`; it is not assumed to be available in the default branch. For supported hardware and image formats consult the matching PR workflow output. `Dunav` is a private test/production home and not a shipping default.

## Collaboration

Follow [AGENTS.md](../../AGENTS.md), upstream licensing, protected branch review, no secrets and explicit owner approval for production deployment. Capture issue/PR reference, precise changed scope, tests, migration and rollback.
