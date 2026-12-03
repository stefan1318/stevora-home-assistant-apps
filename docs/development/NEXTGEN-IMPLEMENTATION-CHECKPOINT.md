# Next-Gen implementation checkpoint

Checkpoint for the coordinated implementation. The commits below identify the source used for local validation before this checkpoint-only commit. Integrated field acceptance and CODE COMPLETE remain open.

| Product | Branch | Code baseline | PR |
| --- | --- | --- | --- |
| OS 1.3.0 | `codex/unified-nextgen-os` | [`b6823628ce650f37c6a501c76c41c12c6ea2a2da`](https://github.com/stefan1318/stevora-home-assistant-apps/commit/b6823628ce650f37c6a501c76c41c12c6ea2a2da) | [#48](https://github.com/stefan1318/stevora-home-assistant-apps/pull/48) |
| Android 2.3.0 | `codex/unified-nextgen-android` | [`aab27290d30429dd40b8c05a5b1d527e2a222248`](https://github.com/stefan1318/Ha_android/commit/aab27290d30429dd40b8c05a5b1d527e2a222248) | [#8](https://github.com/stefan1318/Ha_android/pull/8) |
| iOS 2.7.0 | `codex/unified-nextgen-ios` | [`0bdeafa7c1f6488e7ead9dd9a65c3f67c58fc2e6`](https://github.com/stefan1318/stevora-ios-private/commit/0bdeafa7c1f6488e7ead9dd9a65c3f67c58fc2e6) | [#3](https://github.com/stefan1318/stevora-ios-private/pull/3) |

## DONE

- [#45](https://github.com/stefan1318/stevora-home-assistant-apps/issues/45) and [PR #46](https://github.com/stefan1318/stevora-home-assistant-apps/pull/46). Manifest 2.0 and Experience v2 negotiate supported versions, scope data to the installation and account, and preserve the original Home Assistant action checks. Hub v2 now returns a scoped, paginated activity stream. OS, Android and iOS use it. Server restart, a cursor older than the retained history or a changed visibility scope trigger a reset. Hub settings persist. Older flat settings migrate without losing the revision.
- [#44](https://github.com/stefan1318/stevora-home-assistant-apps/issues/44). Recovery status and recent Hub activity are visible on the OS UI. Earlier commits address unassigned automations, the Memory browser regression, physical-device grouping and Update Center stale-state indication.
- Local tests. OS 110 Python tests passed with a Python 3.9 event-loop compatibility policy, and Chromium onboarding and adaptive browser flows passed. The native image suite passed 16 tests and the web renderer passed 10 Node tests. Android `testFullDebugUnitTest --tests '*Stevora*'` passed in the temporary shallow checkout, using the existing shared Adaptive fixtures. iOS unsigned device-target Xcode build completed. The LAB release manifest generator accepted synthetic valid asset metadata and rejected a wrong digest. No final release pipeline was dispatched for this checkpoint.

- Mobile state recovery. Android tests cover scope and stale events after a new snapshot. iOS tests cover subscription acknowledgement, matching event IDs and recovery with a new authoritative snapshot.
- Hub action regression covers wrong installation, wrong panel, confirmation, duplicate requests and acknowledgement after a single service call. OS Home and Rooms now count physical devices separately from sensor readings.
- Panel voice grants one automatic launch per installation per eight seconds. Android retries transient Assist pipeline failures, cancels capture promptly, serializes kiosk PIN checks and distinguishes attached USB from granted access.
- Latest local validation. OS 112 Python and 11 Node tests passed. Chromium onboarding and adaptive browser tests passed. Android 18 STEVORA unit tests passed in the temporary shallow checkout. iOS contract checks and the unsigned device-target Xcode build passed.

- Hub 2.9 reports its new runtime version. Initial journal reads and resets include current readable states. Changes to read or control permissions invalidate an existing cursor even for the same account. Android consumes snapshot metrics, and Android, iOS and the native web filter activity against the snapshot when present. The state subscription still supplies complete live state and attributes. API regressions cover restart, ordinary continuation, a change to control permissions and revoked reads.
- Latest Hub validation. OS 114 Python tests and JavaScript syntax check passed. Android STEVORA unit suite passed. iOS Swift contract checks and the unsigned device-target Xcode build passed. No final release pipeline was dispatched.

- iOS Hub wire regression verifies the snapshot filters revoked events and a repeated cursor cannot loop pagination. The Swift contract checker and unsigned device-target build passed on this code baseline.

- Hub pagination. Android drains pending pages promptly and rejects invalid continuation cursors. The native web UI rejects stale, repeated continuation or cross-scope cursors. Android STEVORA JVM tests, 11 Node tests and the Chromium adaptive flow passed. No final release pipeline was dispatched.

- Hub settings now request private atomic writes. A regression test proves that an unflushed journal tail is not fabricated after restart and that the epoch reset invalidates the old cursor. OS 115 Python tests passed.
- #47 Wall Panel diagnostics use a vendor adapter probe contract for LED, RS485, PoE and DSP. Without an adapter these are SDK dependent. A failing adapter does not hide working platform capabilities. Android 50 STEVORA and Assist service tests passed. iOS Swift contracts and both signing settings checks passed.

- #44 Backups now display size and known destinations from Supervisor. Chromium passed backup creation, metadata display and presence of the restore route. Actual restore stays under owner acceptance.

- #44 IPv4 changes require review of the old and new method, addresses, gateway and DNS. Cancel is the default focus. The dialog provides local console recovery and refuses confirmation after the session is lost. Browser checks cover valid submission, invalid CIDR/gateway/DNS and cancellation. The native renderer suite passed 11 tests.

## PARTIAL

- Home Hub 2.9. Recovery serves a bounded private journal. It restores event metadata across restarts without persisting entity values. After restart the reset response carries current states drawn from Home Assistant. Sudden power loss can discard events not yet flushed by the delayed save. Live integration across all three clients and full runtime discovery acceptance remain open.
- [#47](https://github.com/stefan1318/stevora-home-assistant-apps/issues/47). Panel registration, protected kiosk/PIN, scoped commands and foreground wakeword behavior exist. Background microphone software is in Android commit `f16d7ff`. Wakeword after reboot and multi-panel coordination need device acceptance. LED, RS485, PoE and DSP vendor capabilities remain SDK dependent.
- Full #44–47 acceptance remains open, including all applicable UI regression checks, restoration, and versioned 1.3.0 release acceptance.

## TODO

- Exercise the Hub recovery contract against a running Home Assistant installation with both mobile clients. Validate subscription, restart, permission revocation and runtime discovery end to end using a test home.
- Android `AssistVoiceInteractionService` already implements the approved background panel path. Physical verification is listed below.
- Continue the remaining #44–47 audit and recovery coverage after the explicitly authorized test build dispatch.

## PENDING OWNER TESTS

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

## Dispatched test release candidate

- OS UTM ARM64 and Pi 4: [47063444733](https://github.com/stefan1318/stevora-home-assistant-apps/actions/runs/47063444733), tag `stevora-os-lab-v1.3.0`, source `46a9480f7a4720ce7aa77437ea87c8919e7e5826`.
- Android debug [47063321560](https://github.com/stefan1318/Ha_android/actions/runs/47063321560) and signed/Firebase [47063327401](https://github.com/stefan1318/Ha_android/actions/runs/47063327401), source `76e5c9182168b613330dbf6e5f83ded18a80c683`.
- iOS unsigned IPA [47063653493](https://github.com/stefan1318/stevora-ios-private/actions/runs/47063653493), source `18ca4cb0268f5b4cc627c62860e25862fa973a6e`, using the dedicated iOS Mac runner after GitHub declined to assign the hosted runner for billing.
- The dispatch establishes no publication or owner acceptance. This checkpoint-only update follows the pinned sources above.

## UI/UX 3.0 checkpoint

The shared slate, violet and mint styling is integrated in OS `4364454`, Android `0cdb31d` and iOS `c24b57f6a`.
The OS browser fixture exercises Home, Rooms, Device Details, Climate, Energy, System, Administration and Wall Panel Manager. It takes 48 captures across 1440, 820 and 390 px, comparing the active renderer under the 1.1.5 stylesheet and UI/UX 3.0 stylesheet. It checks visibility, horizontal overflow, stylesheet generation and changed screenshots. It does not evaluate the old backend or legacy page structure.
Android compiled with its STEVORA and Assist unit suites. iOS Swift contracts and unsigned Release compilation passed. Native Android and iOS screenshot acceptance remains open.
Complete screen-specific mobile layouts and Wall Panel ambient layout, add native screenshot acceptance and finish OS functional and accessibility coverage before dispatching a coordinated UI/UX release. The OS LAB 1.3.1 tag already exists; the workflow is prepared for the unused 1.3.2 tag.

### UI/UX 3 native screen follow-up

- OS `04c6acb`: responsive room directory, localized search and retained keyboard focus. Chromium functional and 48 visual comparisons passed.
- Android `ac1d2ba` and `6d09396`: dimmed ambient clock and dedicated wake action for approved panels; dark Compose onboarding surface and controls. The targeted unit suite and local debug assemble passed. The emulator ran and captured onboarding. Physical kiosk, proximity and the authenticated ambient-to-room transition still need acceptance.
- iOS `c034edcfe`: adaptive Home metrics and shortcut grid, shared Settings surfaces and reduced-motion behavior for gauge and detail animations. The unsigned device build and simulator Debug build passed. Bulgarian onboarding was captured from the running iPhone simulator.
- Next: verify authenticated mobile Home, Climate, Energy and administration with test home and screen capture. Complete remaining dedicated adaptive layouts and retain the release gate until that coverage is established.
