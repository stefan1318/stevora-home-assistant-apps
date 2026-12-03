# Next-Gen implementation checkpoint

Checkpoint for the coordinated implementation. The commits below identify the source used for local validation before this checkpoint-only commit. Integrated field acceptance and CODE COMPLETE remain open.

| Product | Branch | Code baseline | PR |
| --- | --- | --- | --- |
| OS 1.3.0 | `codex/unified-nextgen-os` | [`891d078804198bb71a44b71019eacd4958a31c89`](https://github.com/stefan1318/stevora-home-assistant-apps/commit/891d078804198bb71a44b71019eacd4958a31c89) | [#48](https://github.com/stefan1318/stevora-home-assistant-apps/pull/48) |
| Android 2.3.0 | `codex/unified-nextgen-android` | [`9d183ccdcd2ae78c4503961cab70e1ba23da9362`](https://github.com/stefan1318/Ha_android/commit/9d183ccdcd2ae78c4503961cab70e1ba23da9362) | [#8](https://github.com/stefan1318/Ha_android/pull/8) |
| iOS 2.7.0 | `codex/unified-nextgen-ios` | [`d96dc38ba132c876306cdfce6397a31d1988d681`](https://github.com/stefan1318/stevora-ios-private/commit/d96dc38ba132c876306cdfce6397a31d1988d681) | [#3](https://github.com/stefan1318/stevora-ios-private/pull/3) |

## DONE

- [#45](https://github.com/stefan1318/stevora-home-assistant-apps/issues/45) and [PR #46](https://github.com/stefan1318/stevora-home-assistant-apps/pull/46). Manifest 2.0 and Experience v2 negotiate supported versions, scope data to the installation and account, and preserve the original Home Assistant action checks. Hub v2 now returns a scoped, paginated activity stream. OS, Android and iOS use it. Server restart, a cursor older than the retained history or a changed visibility scope trigger a reset. Hub settings persist. Older flat settings migrate without losing the revision.
- [#44](https://github.com/stefan1318/stevora-home-assistant-apps/issues/44). Recovery status and recent Hub activity are visible on the OS UI. Earlier commits address unassigned automations, the Memory browser regression, physical-device grouping and Update Center stale-state indication.
- Local tests. OS 109 Python tests passed with a Python 3.9 event-loop compatibility policy, and Chromium onboarding passed. Android `testFullDebugUnitTest --tests '*Stevora*'` passed in the temporary shallow checkout, using the existing shared Adaptive fixtures. iOS unsigned device-target Xcode build completed. The LAB release manifest generator accepted synthetic valid asset metadata and rejected a wrong digest. No final release pipeline was dispatched for this checkpoint.

## PARTIAL

- Home Hub 2.9. Its legacy status endpoint still reports the existing Hub version. Recovery serves the current process's bounded journal and requires a fresh snapshot after restart. Restart- or crash-durable journal replay and integrated cross-platform recovery tests are open.
- [#47](https://github.com/stefan1318/stevora-home-assistant-apps/issues/47). Panel registration, protected kiosk/PIN, scoped commands and foreground wakeword behavior exist. Background microphone service ownership, wakeword across restart and multi-panel voice coordination remain open. OEM adapters for LED, serial/RS485 and other optional hardware still need implementation or verified device-specific support.
- Full #44–47 acceptance remains open, including all applicable UI regression checks, restoration, and versioned 1.3.0 release acceptance.

## TODO

- Add explicit gap and durable replay semantics in OS `custom_components/stevora/home_hub.py` and `hub_api.py`. Extend `tests/stevora/test_home_hub.py` with abrupt restart, oldest retained event and scope-switch scenarios. Verify that each client refreshes a live Manifest/state snapshot after a reset before exposing current data.
- Then centralize the Android microphone owner in `StevoraWallPanelActivity.kt` and the existing Android Assist lifecycle. Exercise permission revoke, Assist handoff, restart and screen-state transitions with instrumented tests before real-device acceptance.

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
- `.github/workflows/stevora-os-release.yml` and `distribution/native-image/scripts/lab-release-manifest.py` handle verified release metadata. Next local check: add a maintained synthetic regression test for digest, URL, target and channel failures.
