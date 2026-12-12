# ADR-008: Lean Core Rebuild & Zero-Dependency Platform Scope (Phases 2–20)

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes:** None (extends ADR-004, ADR-005, ADR-006, ADR-007)

## Context

Alpha 0.5 validated 7 cognitive engines, SQLite storage, AES-256-GCM backups, a local heuristic AI stub, and a standalone Steampunk Vitoriano console across ~11,400 lines of TypeScript (including ~3,450 lines across 7 engines alone due to repeated switch routing, envelope helpers, and store boilerplate). Completing Phases 2 through 20 by copy-pasting those patterns would triple boilerplate without adding domain value and would push Desktop/Mobile beyond ADR-004's zero-dependency Node-native constraint.

## Decisions

1. **Declarative Engine Foundation (Lean `BaseEngine` & Domain Storage):**
   - `BaseEngine` provides declarative command/query handler registration (`onCommand`, `onQuery`), unified failure/event envelope builders, and shared payload validation helpers so `canHandle`/`canHandleQuery` derive directly from handler tables with zero duplicated routing switches.
   - New Phase 3–12 domain entities persist in a shared SQLite `domain_records(collection, id, version, schema_version, deleted_at, created_at, updated_at, payload)` table (Schema Migration v2) mapped seamlessly by `SqliteRepository` alongside the existing 14 Alpha 0.5 tables, preserving 100% backwards compatibility.
   - Engines accept repository and search-index ports (`IRepository<T>`, `SearchIndex`) rather than importing concrete SQLite internals (`KnowledgeEngine` decouples from `KnowledgeSearchIndex`).

2. **Closure of Carried-Forward Kernel Gaps (`RM-001 §8.2`):**
   - `SafeMode` admits only a documented diagnostic and recovery command/query subset (`KernelHealthQuery`, `SafeModeDiagnostics`, `BackupSnapshot`, `VerifyIntegrity`, `RecoveryShutdown`) while refusing arbitrary mutating dispatch with `KernelNotReadyError`.
   - `RegisterEngine` and `UnregisterEngine` are supported as Kernel-managed runtime commands legal pre-boot and in `Ready`/`Running` for verified plugin loading (Phase 10), preserving structural validation and `HealthMonitor` tracking/untracking.

3. **Three-Primitive Routing & Chronicle Separation (`ARCH-000 §8`):**
   - Cross-engine domain reactions previously embedded inside `src/interaction/AurelianRuntime.ts` move into `src/chronicles/` (`CoreCognitiveChronicle` plus Finance, Research, AI, Health, and Knowledge Chronicles), communicating exclusively through Kernel buses.

4. **Desktop & Mobile Boundary under ADR-004:**
   - **Included (Zero-Dependency):** Node-native host launcher/service generator, `.aurelian` file-association manifest generator, signed release auto-update verifier, structured `CrashReporter`, plus an offline-first Progressive Web App (`manifest.webmanifest`, `sw.js`, Web Notifications, `/api/widget` feed) served cleanly over HTTP without external URLs.
   - **Excluded / Deferred:** Native Electron/Tauri shells, `.apk`/`.ipa` mobile store binaries, and OS home-screen widgets require external native SDKs (Chromium, Rust, Android SDK, Xcode) prohibited by ADR-004 and absent from the host toolchain; they require a dedicated superseding ADR.

## Consequences

- Code volume per new engine drops significantly while maintaining strict type safety (`erasableSyntaxOnly: true`), Kernel purity, and Engine isolation.
- All 218+ existing behavioral, architectural, and static web guarantees remain backward compatible.
- Local auth defaults to `open-local` on explicit loopback/ephemeral hosts unless configured with `authMode: 'token-required'` or unlocked via identity initialization, allowing existing HTTP tests to run seamlessly while validating strict fail-closed security in dedicated security tests.
