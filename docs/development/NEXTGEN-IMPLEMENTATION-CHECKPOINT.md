# Next-Gen implementation checkpoint

Checkpoint for the coordinated implementation. The commits below identify the source used for local validation before this checkpoint-only commit. Integrated field acceptance and CODE COMPLETE remain open.

| Product | Branch | Code baseline | PR |
| --- | --- | --- | --- |
| OS 1.3.0 | `codex/unified-nextgen-os` | [`dd7c9f662c85919997d72740cdf1017c10c96eb4`](https://github.com/stefan1318/stevora-home-assistant-apps/commit/dd7c9f662c85919997d72740cdf1017c10c96eb4) | [#48](https://github.com/stefan1318/stevora-home-assistant-apps/pull/48) |
| Android 2.3.0 | `codex/unified-nextgen-android` | [`34e0c19780084e55097f8088df4a46b37f3b66d7`](https://github.com/stefan1318/Ha_android/commit/34e0c19780084e55097f8088df4a46b37f3b66d7) | [#8](https://github.com/stefan1318/Ha_android/pull/8) |
| iOS 2.7.0 | `codex/unified-nextgen-ios` | [`4c3b8d479ab190d095a23e2544bf04b39876dc6f`](https://github.com/stefan1318/stevora-ios-private/commit/4c3b8d479ab190d095a23e2544bf04b39876dc6f) | [#3](https://github.com/stefan1318/stevora-ios-private/pull/3) |

## DONE

- [#45](https://github.com/stefan1318/stevora-home-assistant-apps/issues/45) and [PR #46](https://github.com/stefan1318/stevora-home-assistant-apps/pull/46). Manifest 2.0 and Experience v2 negotiate supported versions, scope data to the installation and account, and preserve the original Home Assistant action checks. Hub v2 now returns a scoped, paginated activity stream. OS, Android and iOS use it. Server restart, a cursor older than the retained history or a changed visibility scope trigger a reset. Hub settings persist. Older flat settings migrate without losing the revision.
- [#44](https://github.com/stefan1318/stevora-home-assistant-apps/issues/44). Recovery status and recent Hub activity are visible on the OS UI. Earlier commits address unassigned automations, the Memory browser regression, physical-device grouping and Update Center stale-state indication.
- Local tests. OS 110 Python tests passed with a Python 3.9 event-loop compatibility policy, and Chromium onboarding and adaptive browser flows passed. The native image suite passed 16 tests and the web renderer passed 10 Node tests. Android `testFullDebugUnitTest --tests '*Stevora*'` passed in the temporary shallow checkout, using the existing shared Adaptive fixtures. iOS unsigned device-target Xcode build completed. The LAB release manifest generator accepted synthetic valid asset metadata and rejected a wrong digest. No final release pipeline was dispatched for this checkpoint.

- Mobile state recovery. Android tests cover scope and stale events after a new snapshot. iOS tests cover subscription acknowledgement, matching event IDs and recovery with a new authoritative snapshot.
- Hub action regression covers wrong installation, wrong panel, confirmation, duplicate requests and acknowledgement after a single service call. OS Home and Rooms now count physical devices separately from sensor readings.
- Panel voice grants one automatic launch per installation per eight seconds. Android retries transient Assist pipeline failures, cancels capture promptly, serializes kiosk PIN checks and distinguishes attached USB from granted access.
- Latest local validation. OS 112 Python and 11 Node tests passed. Chromium onboarding and adaptive browser tests passed. Android 18 STEVORA unit tests passed in the temporary shallow checkout. iOS contract checks and the unsigned device-target Xcode build passed.

## PARTIAL

- Home Hub 2.9. Its legacy status endpoint still reports the existing Hub version. Recovery serves a bounded private journal. It restores event metadata across restarts without persisting entity values. After restart clients receive a reset marker and must use the authoritative live snapshot for values. Sudden power loss can discard events not yet flushed by the delayed save. Live integration across all three clients and full runtime discovery acceptance remain open.
- [#47](https://github.com/stefan1318/stevora-home-assistant-apps/issues/47). Panel registration, protected kiosk/PIN, scoped commands and foreground wakeword behavior exist. Dedicated Wall Panel background microphone ownership, wakeword across restart and device-level validation of multi-panel coordination remain open. OEM adapters for LED, serial/RS485 and other optional hardware still need implementation or verified device-specific support.
- Full #44–47 acceptance remains open, including all applicable UI regression checks, restoration, and versioned 1.3.0 release acceptance.

## TODO

- Verify legacy Hub version reporting and v2 runtime discovery on the actual OS routes. Extend tests in `tests/stevora/test_hub_api.py` for an installation reset followed by a fresh snapshot and permission changes on reconnect.
- Wire approved Wall Panel scope into the Android Assist lifecycle in `AssistVoiceInteractionService`. Cover opt-in, permission revocation, contention with foreground capture, screen-state and restart transitions before physical acceptance.
- Complete applicable UI audit and recovery checks from #44 and optional hardware adapters and fallback tests from #47.

## BLOCKED / external acceptance

- Device Owner, wakeword with the screen off/reboot, and OEM checks require a provisioned physical Android device for final acceptance. The absence of that device does not block software implementation.
- No OTA publication has been attempted for 1.3.0. The official `.github/workflows/stevora-os-release.yml` is registered and active. The authorized `stevora-os-lab-v1.3.0` tag path uses the existing administrator check and publisher credentials, builds both target images, signs and verifies bundles, and verifies the published assets in the same LAB feed used by Update Center. UTM QEMU smoke and Pi 4 build are part of the workflow. Physical boot and rollback remain separate checks. Wait for CODE COMPLETE before creating the tag.

## Prior CI references

These runs predate this code baseline. No result or publication is asserted for the newer commits.

- OS [UTM 47049900105](https://github.com/stefan1318/stevora-home-assistant-apps/actions/runs/47049900105) and [Pi 4 47049899728](https://github.com/stefan1318/stevora-home-assistant-apps/actions/runs/47049899728), commit `3a893ff`.
- Android [debug 47049735105](https://github.com/stefan1318/Ha_android/actions/runs/47049735105) and [signed verification 47049735050](https://github.com/stefan1318/Ha_android/actions/runs/47049735050), commit `201b3ff`. Firebase upload was disabled.
- iOS [unsigned IPA 47049736475](https://github.com/stefan1318/stevora-ios-private/actions/runs/47049736475), commit `6369a0b`.


## OS implementation files

- `custom_components/stevora/home_hub.py`, `hub_api.py`, and `distribution/native-image/web/app.js` implement, protect and consume activity recovery. Automated regression tests are in `tests/stevora/test_home_hub.py` and `test_hub_api.py`.
- `.github/workflows/stevora-os-release.yml` and `distribution/native-image/scripts/lab-release-manifest.py` handle verified release metadata. Maintained synthetic regressions for missing targets, bad digests, bad URLs and non-LAB publication are in `distribution/native-image/tests/test_lab_release_manifest.py`.
