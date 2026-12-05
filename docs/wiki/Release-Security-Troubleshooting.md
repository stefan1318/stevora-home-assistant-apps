# Release gates, privacy and troubleshooting

## Release acceptance

- Clean install and onboarding on a separate system; no private-home defaults or hardcoded entities.
- Correct rooms/devices/capabilities and real-time states with **two independent homes** and multiple roles.
- Admin-only server-side authorization, safe read-only/non-admin behavior, offline and unavailability handling.
- BG/EN labels, migration without loss of preferences/tokens, mobile compatibility and UI accessibility.
- Hardware/image architecture and UEFI/QEMU/UTM/Raspberry Pi tests reported **separately**.
- A signed OS update and trusted publisher key are not equivalent to a verified rollback; exercise **A/B rollback**, backup restore and power/reboot failures.
- iOS unsigned IPA and Android debug APK are **test artifacts**; platform signing, upgrades and on-device acceptance require separate evidence.

## Security / privacy

Never commit certificates/private keys, access tokens, personal home addresses, raw chat exports, production entity IDs or customer data. Store sensitive release credentials in appropriately scoped secret management. Use HA/OS authentication and backend permissions. Do not disable TLS validation. For local MCP memory services, do not publish unauthenticated ports. Owner-only Memory & Sync must remain private and opt-in; its outbox proposals are **pending_review**, not accepted changes.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Interface stuck at splash / waiting for Core | Check HA Core/Supervisor service state, logs, reverse proxy and local vs external routes; isolate access path before modifying authentication. |
| Rooms/entities missing | Check HA registry, authenticated user's access, hidden/disabled/unavailable categories, manifest revision and explicit mappings. |
| Device wrongly classified | Verify real HA metadata, physical device registry and administrator grouping; do not guess identifiers. |
| Backlight appears as a separate tile | Inspect parent-device association and diagnostics; current architecture requires a verified parent capability or manual association. |
| OTA or install failed | Stop production rollout, preserve backup and logs, verify artifact commit/architecture and follow PR-specific recovery procedure. |
| CI passes but the app does not work | Check scope of the tests; real on-device/on-VM acceptance is a separate release gate. |

## Follow-up and evidence

Use issue/PR links, exact SHA, workflow run, screenshots/log excerpts with private data redacted, tested hardware and rollback outcome. [PRs](https://github.com/stefan1318/stevora-home-assistant-apps/pulls) · [Actions](https://github.com/stefan1318/stevora-home-assistant-apps/actions).
