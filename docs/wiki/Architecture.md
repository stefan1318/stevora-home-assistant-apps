# Architecture & cross-platform contract

## Logical topology

```text
Home Assistant Core / Supervisor / device registries
  -> STEVORA OS adapter + authenticated capability/manifest API
  -> permission-scoped rooms, devices, services, profiles, translations
  -> STEVORA native UI (primary /)
  -> STEVORA Android and iOS native clients
```

These describe the **approved architecture**. Until native OS API compatibility is verified, existing Home Assistant OAuth/WebSocket paths may remain in place as legacy compatibility adapters.

## Core invariants

1. **Isolation:** installation, home and authenticated user scope on every read/write; no hidden role escalation through a mobile UI.
2. **Discovery:** classify physical devices using HA device/entity/area registries and real supported capabilities; never inject developer-home IDs or silently drop unknown entities.
3. **Control:** typed, validated service actions; backend permissions on every operation; unavailable/offline is not controllable.
4. **Localization:** Bulgarian and English, while preserving user-defined room/device labels.
5. **Compatibility:** explicit versioned schema/revision, backwards-compatible migration, tests covering at least two independent homes and admin/non-admin accounts.
6. **Backlight rule (2026-12-03/04):** parent-device capability with proven registry link or explicit administrator association; no independent backlight tile; ambiguous link remains in diagnostics, not guessed.
7. **Voice:** only installed/configured assistants; explicit platform permissions and consent. No synthetic available status.
8. **Privacy:** owner-only Memory & Sync is not part of public OS/mobile releases.

## Relevant sources

- [Approved development policy](https://github.com/stefan1318/stevora-home-assistant-apps/blob/codex/unified-premium-ui-2/STEVORA_ECOSYSTEM_POLICY.md)
- [Adaptive Phase 1](https://github.com/stefan1318/stevora-home-assistant-apps/pull/35)
- [Adaptive Phase 1+2 UTM candidate](https://github.com/stefan1318/stevora-home-assistant-apps/pull/37)
- [Premium UI v2 foundation](https://github.com/stefan1318/stevora-home-assistant-apps/pull/67)
- [Android](https://github.com/stefan1318/Ha_android) · [iOS private](https://github.com/stefan1318/stevora-ios-private)

## Status semantics

**Proposed** ≠ **implemented on a branch** ≠ **passed CI** ≠ **accepted on real hardware** ≠ **released**. Do not copy future contract examples into production configuration without verifying their implementation.
