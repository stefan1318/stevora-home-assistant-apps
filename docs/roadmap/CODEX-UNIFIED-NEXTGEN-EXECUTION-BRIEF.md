# CODEX EXECUTION BRIEF — STEVORA UNIFIED NEXT-GENERATION RELEASE

You are responsible for ONE coordinated, complete cross-repository implementation and verified build cycle.

## Canonical sources
1. OFFICIAL issue: https://github.com/stefan1318/stevora-home-assistant-apps/issues/45
2. Master plan: docs/roadmap/STEVORA-UNIFIED-NEXTGEN-1.2.0-2.2.0-2.6.0.md on planning/unified-nextgen-release-20261130 in stefan1318/stevora-home-assistant-apps
3. Android plan: docs/roadmap/STEVORA-ANDROID-2.2.0-UNIFIED-NEXTGEN.md on same-named branch in stefan1318/Ha_android
4. iOS plan: docs/roadmap/STEVORA-IOS-2.6.0-UNIFIED-NEXTGEN.md on same-named branch in private stefan1318/stevora-ios-private
5. Existing #44 and #41, past Adaptive Phase 1/2 PRs, and real current branch/code/CI status.

## Mandatory procedure
A. Inspect all three repositories, active PRs/branches, CI, existing runner capacity, code, tests, current OS native renderer and signed OTA, Android signing and Firebase workflows, iOS unsigned IPA pipeline. Detect conflicts between older wording and new owner decisions in the canonical master plan.
B. Produce and review a cross-platform versioned Manifest 2.0 + Hub 2.9 + Adaptive Experience 2.0 + UI/UX 3.0 specification, schema fixtures and security plan; derive implementation workstreams with explicit ownership/PRs. Plan centrally, develop in parallel, integrate in one coordinated cycle.
C. Implement the entire agreed scope: STEVORA OS 1.2.0 native UI/core Hub; iOS 2.6.0 native SwiftUI dynamic UI; Android 2.2.0 native Compose dynamic UI; server-driven navigation, advanced physical-device backlight children, Climate (single/multi/multi-zone heat pump), Energy, robot/extensible capability templates, admin/settings, real-time confirmed action UX, premium animated design and appropriate accessibility.
D. Add unit, component, contract, integration, e2e, security, migration, dual-home, roles, locale, accessibility, offline, state-revision and performance tests. Bring #44 P1/P2 and #41 acceptance into one release matrix.
E. Build UTM ARM64 / Pi4 images when supported; iOS unsigned IPA and provenance; Android debug and FULL release artifact signed with original approved credentials. Upload to Firebase App Distribution only if original signing keys, valid credentials and authorized tester targeting actually exist. No fake signatures, secret replacements or unsupported success claim.
F. Supply exact GitHub PR links, commit SHAs, Actions run URLs, artifacts, test matrix, signatures/hashes, Firebase release ID or explicit blocker, rollback/backup evidence and release candidate verdict.

## Hard gates
- Do not merge main, deploy Dunav, push signed OTA, overwrite user devices or distribute public releases without explicit approval.
- Never commit secrets; do not generate a replacement Android signing key to present as same release identity.
- Do not reintroduce Home Panel standalone, HA compatibility-only mode, or static entity-driven navigation.
- No partial 'done' status. Clearly report implemented vs tested vs built vs signed vs distributed and any blocked requirement.
- Preserve BG/EN, Admin/User/Panels and multi-home isolation at every layer.
