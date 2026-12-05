# Installation, development and verification

## A. Existing `main` Home Assistant Apps

The repo exposes `repository.yaml` and `stevora_memory_mcp/`, `stevora_memory_bridge/`, `sync_bridge/`. For a supported app, add the GitHub repository under **Home Assistant → Settings → Apps → Install app → Repositories**, then inspect the app README/configuration. Do not assume the main branch contains a standalone STEVORA OS image or the newest Universal Integration.

The `stevora_memory_mcp` component grants **unauthenticated, read-only local memory access**. Do not map the MCP listener to host/public ports. See [memory bridge README](../../stevora_memory_bridge/README.md) and [manual sync bridge](../sync-bridge.md).

## B. OS, Universal Integration and UTM image candidates

1. Select the **exact PR/head commit** and inspect its **base branch** (many PRs are stacked).
2. Open that PR's CI run and verify image architecture, packaging and supplied test artifact, not just green source checks.
3. Use a disposable VM/UTM install; keep real Home Assistant systems untouched.
4. Verify boot, clean onboarding, UI on `/`, real independent-home discovery, roles, devices, network restarts, migrations, backup and full restore.
5. For updates, additionally verify signature trust, A/B failure rollback, data persistence and recovery before any production rollout.

Useful review anchors: [ARM64 UTM candidate #37](https://github.com/stefan1318/stevora-home-assistant-apps/pull/37); [latest UI #67](https://github.com/stefan1318/stevora-home-assistant-apps/pull/67). Neither is labeled a publicly supported stable release here.

## CI / workflow evidence

Check [Actions](https://github.com/stefan1318/stevora-home-assistant-apps/actions) for exact workflow, head SHA, pass/fail, artifact and expiry. A UEFI smoke boot, simulated Core browser test or passing unit test is not a complete physical Raspberry Pi test. Never invent OTA signatures, successful restore or Firebase/mobile test evidence.

## Development checklist

Maintain a focused branch, document changed API/contracts and migration, add regression tests for two homes, BG/EN, disabled/unavailable entities and permission-scoped actions. Run actual tests/builds and report commands, results, hardware limitations and rollback. Changes to `main`, production hosts or released artifacts require human approval.
