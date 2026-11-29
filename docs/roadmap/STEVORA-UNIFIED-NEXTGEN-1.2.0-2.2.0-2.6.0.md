# STEVORA ECOSYSTEM — UNIFIED NEXT-GENERATION RELEASE
**Official coordinated development stage | Decision date: 2026-11-30 | Planning status: APPROVED FOR DEVELOPMENT, NOT RELEASED**

## Target versions
- STEVORA OS **1.2.0** (single complete ecosystem, native interface)
- STEVORA Android **2.2.0** (full signed release + Firebase App Distribution target; mandatory signing credentials gate)
- STEVORA iOS **2.6.0** (native SwiftUI, unsigned IPA / AltServer-compatible path remains supported)
- STEVORA **Manifest 2.0** (versioned canonical capability/device/experience contract)
- STEVORA **Home Hub 2.9** (core STEVORA OS service, source of live truth)
- STEVORA **Adaptive Experience Engine 2.0**
- STEVORA **Next-Generation UI/UX 3.0**

**ONE coordinated engineering cycle** across three repositories; parallel workstreams and module-specific commits/PRs; one end-to-end integration, acceptance and release candidate. Do NOT split into a series of reduced feature releases. This plan is not evidence that code exists or any build was produced.

## Binding product architecture decisions
1. There is NO separate Home Panel product: its heritage, visual language and control behavior are integrated into STEVORA Native UI. Do not retain Home Panel 7.1.1 as an independent deliverable.
2. There is NO Universal Integration-only / legacy / lite / generic Home Assistant compatibility mode. A STEVORA installation is the complete ecosystem; Home Assistant remains an internal technical substrate for integrations and entities. No standalone partial mode.
3. Home Hub 2.9 is an independent core service within STEVORA OS; it mediates HA adapters and provides authorization, device registry, action routing, state/event sync, diagnostics, configuration, migration, auditing and recovery.
4. Manifest 2.0 models **physical devices**, their entities, capabilities, relationships, zones, actions, units, range/steps, permissions, availability, presentation metadata, localization and schema revisions. Never hardcode room names, entities, brands or device counts.
5. OS Native UI, iOS and Android each have **native renderers** of the same versioned experience contract. No WebView copy for mobile. STEVORA OS determines enabled sections, pages, controls, settings, priorities and permissions. Each renderer conforms to its platform's accessibility and interaction conventions.
6. Sections are capability-driven and conditional: Rooms, Lighting, Climate (single/independent multi-unit/heat pump multi-zone), Energy (meter, PV, inverter, battery, EV), Robots, Security, Cameras, Water/Irrigation, Media, Automations, Integrations, system settings and future categories. Missing capabilities do not produce empty fake sections. Semantic plugin/renderer registration supports new categories without a fixed universal navigation list.
7. Settings are dynamically exposed by capability, installed subsystem and effective Admin/User/Panels permissions; admin can arrange/group/rename/override visibility; personal favorites and layout preferences are separate from system configuration.
8. **Backlights: policy superseded for THIS NEXT TEST STAGE.** Do not globally exclude them. Discover and attach as advanced/secondary capabilities of the associated physical device (backlight/indicator/config controls) where relationship is verified. Don't list them as duplicate physical devices; don't autonomously toggle or change state on discovery/boot/migration; enforce permission/capability safety. Unknown relationships require admin review, not name-only binding. Older no-backlight-control language in #44/#41 is superseded by this explicit product decision only after test-stage implementation; existing deployed behavior stays untouched until approved.
9. Every action displays command requested → pending → HA/Hub acknowledgment → confirmed fresh state, with timeout/error/reconnect/staleness and recovery; optimistic UI never masquerades as confirmed state.
10. No direct operational changes to production Dunav, no merge to main, no forced OTA and no automatic deployment without explicit owner approval.

## Data and interface contracts
- Define a canonical, schema-validated Manifest 2.0 with stable home/device/capability/action IDs, physical-device ↔ entity provenance, entity relationships, category, primary/secondary/diagnostic roles, schema_version, min_client_version, capability_version, locale BG/EN, revisions, availability, staleness and precise supported operations. Support multi-home isolation and permission-scoped snapshots.
- Hub API endpoints or equivalent RPC for bootstrap/session, manifest snapshots, delta updates/event replay with monotonic revision, action request/receipt/result, permission-scoped navigation+settings schemas, diagnostics, health and config migrations.
- Action idempotency, correlation IDs, server-side RBAC, per-device permission enforcement, event audit and explicit unavailable/read-only/unsupported/error states.
- Experience schema: page groups, navigation, icon/motion semantics, views/tiles/details/sheets, forms, charts, controls, empty/loading/error layouts, role-visible settings and personalization; never ship remotely executable arbitrary UI code.
- Unknown schema fields are safely ignored; unsupported action widgets are disabled with explanation, not silently turned into generic controls. Negotiate compatibility and require a client update when no safe renderer exists.
- Data freshness indicators, cached last-known state and user-visible reconnection behavior; offline operations MUST NOT silently replay unsafe actions.

## Mandatory functionality
### Devices / Rooms / Lighting
Group by physical device first, derive room counts from distinct physical devices, not raw entities; let administrators resolve ambiguous associations. Capability-oriented light controls (relay, brightness, color, grouped channels, scenes, advanced backlight/indicator settings). Use separate diagnostics/details and consistent BG/EN naming. No HA default device dialogs in STEVORA surface.

### Climate / Issue #44
Implement single climate unit, multi independent split AC, and shared heat-pump system with >=3 independently controlled zones, distinct system card, per-zone controllers/sensors/actuators, current/target temperature, humidity, operating modes, trends and last-report freshness. Dynamic sensor-to-zone association with admin overrides. Sensor-only zones are read-only. Whole-degree setpoint steps where the actual climate device supports them. Native OS/iOS/Android UI parity.

### Energy / Issue #41
Capability-driven meter-only, PV+inverter, PV+inverter+battery+EV configurations; normalized W/kW, Wh/kWh, signed import/export; live flows, historical statistics, costs only with configured tariffs, availability/freshness, energy actions only when capability-advertised and allowed, confirmation and audit for export limit, inverter/battery/EV control. Prefer real HA Energy/Statistics when available. Automation Studio integration through validated actions.

### Robots and extensibility
Generic capability families for cleaners, mowers and future robotic assistants: supported job state, progress, maps/zones only if provided, resume/pause/dock with server-validated actions. Other future categories register through the capability catalog and safe native templates.

### Administration
Unified System, Rooms & Device Manager, Assist Manager, Users & Permissions, Memory, Automation Studio, Climate Analytics, Integrations/Apps, Update Center, Backups, logs/network/storage. Keep permission-sensitive, risky and destructive operations gated by step-specific confirmation and audit. Address #44 P1/P2 findings (automation visibility, update status, physical-device counting, recovery, mobile navigation, settings accessibility).

### Unified live premium UI/UX 3.0
Preserve STEVORA premium identity; modern typography, legible contrast, responsive adaptive surfaces; active icon/tile states driven by real data; contextual color and material, subtle shadows/glass only where performant. Interactions: native spring transitions, morphing device details, expanded advanced controls, informative animated climate/energy flows, loading/pending/success/error/reconnect. Cross-platform design tokens for color, spacing, shape, elevation, typography, icon semantics, motion duration/easing. OS web renderer: performance-conscious browser animations and focus/history navigation; iOS: native SwiftUI and supported platform effects; Android: Jetpack Compose and available Material 3 motion. Respect reduced motion, accessibility/VoiceOver/TalkBack, 200% zoom, small screens and Raspberry Pi 4 performance. Motion target baselines: 100-180ms press, 180-300ms toggle, 250-450ms expansion, 250-500ms navigation, tune via real-device tests. Avoid battery/CPU-heavy continuous decorative animations.

## Platform output
### STEVORA OS 1.2.0
Fully integrated boot/onboarding, native admin UI, Home Hub service, Manifest/experience APIs, HA internal adapter, climate/energy/robot capabilities, admin flows, signed update and rollback/backup verification. Build independent UTM ARM64 and Raspberry Pi 4 test images where CI supports them; preserve existing stable environments.

### Android 2.2.0
Native Compose Adaptive Experience renderer with dynamic rooms/navigation/settings/device details, design system/motion, BG/EN, RBAC, secure credentials, live sync, Climate/Energy. Build debug test APK first and signed FULL release only with the **original authorized keystore/key alias/passwords**. If absent, report a blocking signing gate, never invent/replace keys or falsely claim signed release. Firebase App Distribution upload only when valid Firebase app/project credentials and signed artifact are available and upload succeeds; record distribution evidence and tester scope. No private credentials in repositories or logs.

### iOS 2.6.0
Native SwiftUI Adaptive Experience renderer, dynamic settings/navigation, Climate/Energy, motion/materials/accessibility, Keychain/session security and BG/EN. Preserve proven unsigned IPA CI and AltServer installation path. Sign only if authorized signing provision exists. Avoid automated device installation/replacement.

## Coordinated delivery / repository plan
Primary repo: `stefan1318/stevora-home-assistant-apps`; Android: `stefan1318/Ha_android`; private iOS: `stefan1318/stevora-ios-private`.
- Parallel module-level development in all three repos from reviewed current refs. Shared versioned contract and fixtures MUST be agreed before cross-platform changes are merged.
- Each repo publishes targeted CI artifacts, unit/integration/UI tests, security tests, changelog, provenance and reproducible build metadata; link commit SHA and matching contract revision.
- Full cross-platform release gates: clean install + migration; 2 isolated homes; Admin/User/Panels; BG/EN; one-AC/3-AC/heat-pump-3-zone; meter/PV+battery+EV; smart backlight association; robot present/absent; offline/unavailable/stale; action ack/error; onboarding/auth/session; secure update, fail/reboot/rollback; backup/restore; UTM/RPi4/physical iOS/Android responsiveness; safe defaults and unknown capabilities.
- Security: scoped auth tokens, no secrets persisted in manifest, avoid cert/key leakage, cross-home permission tests, concurrent edits and revision conflicts. Support administratively approved signed OTA and rollback.
- Release only after independently verified evidence for every claimed target. Do not mark as FULL release or Firebase-uploaded without successful signature verification and upload receipt.

## Official issue dependencies / decisions
- [#44 Native OS UI audit, climate center approval, energy coordination](https://github.com/stefan1318/stevora-home-assistant-apps/issues/44)
- [#41 Energy management](https://github.com/stefan1318/stevora-home-assistant-apps/issues/41)
- Historical #41 blocked status is superseded for **development start** by owner decision in #44, NOT by any production readiness claim.
- This document supersedes legacy home-panel, compatibility-mode and backlight-exclusion planning for the new target stage. Codex must inspect current code and identify exact migrations without deleting needed capabilities.

## Codex directive
Execute as ONE coordinated cross-repository task. Audit all relevant current branches/PRs/Actions/CI/secrets availability before touching implementation. Create one integration umbrella with separate traceable module PRs; do not conclude after drafting, scaffolding or a single target. Implement full functional scope, test and build all three products, report exact SHA/PR/run/artifact/test outcomes and remaining blockers. Preserve explicit owner approval gates for main merges, signed OTA, production Dunav and client installs. Security gates are blocking, not optional.