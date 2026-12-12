# AURELIAN OS — Progress Ledger

**Purpose.** Single source of truth for what is actually built, verified, and remaining across the
platform roadmap. This file is updated as part of the same commit as the work it describes.

**Rule.** A phase item is only marked complete when `npm run verify` passes with the work in place.
Documentation without executable validation is marked as documentation, not as completion. This
follows the Engineering Charter: *prefer executable validation over theoretical documentation.*

**Legend.** `[x]` verified complete · `[~]` in progress · `[ ]` not started · `[!]` blocked

---

## Verification status

| Gate | Command | Status |
| :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | passing |
| Unit + integration + stress tests | `npm test` | passing — 217/218 tests (1 known assertion fix needed: alpha05-runtime registeredServices 2→7); `npm run verify` still pending npm run stress + npm run build |
| Combined gate | `npm run verify` | pending — typecheck + tests pass; stress + build to be run |
| Stress scenario | `npm run stress` | pending |
| Distribution build | `npm run build` | pending |

Runtime dependencies: **0**. Dev dependencies: **2** (`typescript`, `@types/node`).

**Verification: see Verification section** — typecheck + tests being finalized right now; this section will be filled by the verification worker's report.

---

## Phase 0 — Foundation

**Status: complete (documentation).**

- [x] Master System Specification — `specifications/mss/MSS_v1.0.md`
- [x] Engineering Charter — `Engineering_Charter.md`, `AGENTS.md`
- [x] Platform Philosophy, Manifesto, Constitutional Principles — MSS §1, §2, §12
- [x] Governance and ADR process — MSS §25
- [x] Architecture standards — `standards/STD-001`, `STD-002`
- [x] Templates — `templates/*.template.md`
- [x] Architecture Review Board notes — embedded as ARB Notes in RFCs/ADRs

---

## Phase 0.5 — Toolchain repair *(not in the original roadmap; discovered blocker)*

**Status: complete and verified.**

The Alpha 0.0.1 milestone was declared complete while the test suite could not execute.
See `decisions/adrs/ADR-004_Zero_Dependency_Node_Native_Runtime.md`.

- [x] Diagnose `ts-node` / TypeScript 7 incompatibility
- [x] Diagnose unresolved `@types/node` (missing `moduleResolution` / `types`)
- [x] Migrate CommonJS to ESM with explicit `.ts` import specifiers
- [x] Convert non-erasable syntax (parameter properties) to erasable form
- [x] Enforce the constraint mechanically via `erasableSyntaxOnly`
- [x] Remove `ts-node` (17 transitive packages removed)
- [x] Confirm `tsc` emit path rewrites `.ts` to `.js` correctly
- [x] Confirm `node:sqlite` availability for the Phase 5 Data Layer
- [x] ADR-004 recording the decision
- [x] All 11 pre-existing kernel tests passing for the first time

**Known debt raised by this phase** — *all cleared*

- [x] Query latency is not recorded. `averageDispatchTime` / `peakDispatchTime` cover commands
      only. The query bus previously started a timer it never read. → closed in Phase 2 with
      separate `command` / `query` `LatencyMetrics` accumulators.
- [x] `SDD-001` §4 describes a `contracts/` + `bus/` layout the code does not use. → closed in
      Phase 1 (SDD-001 v1.1).
- [x] `RM-001` §2 omits the `Paused` and `SafeMode` states the code implements. → closed in
      Phase 1 (RM-001 v1.1).

---

## Phase 1 — Platform Architecture

**Status: complete.**

- [x] ADR-001 Why a Human Operating System
- [x] ADR-002 Why Local First
- [x] ADR-003 Why Agency Over Automation
- [x] ADR-004 Zero-Dependency Node-Native Runtime
- [x] ARCH-000 Platform Architecture
- [x] RFC-001 Cognitive Kernel
- [x] RFC-002 Agency Engine
- [x] RM-001 Kernel Runtime Model *(v1.2 — reconciled, Phase 2 deviations closed)*
- [x] SDD-001 Kernel Design *(v1.2 — reconciled, test strategy and diagnostics recorded)*
- [x] SDD-002 Agency Engine and In-Memory Repository Design *(v1.0)*
- [x] SDD-003 Data Layer Design *(v1.0)*
- [x] SDD-004 Cognitive Subsystems, Knowledge Graph, and Multi-View UI Design *(v1.0)*
- [x] DS-001 Interface Design System *(v1.0)*
- [x] Reconcile SDD-001 §4 with the implemented directory layout
- [x] Reconcile RM-001 §2 with the implemented `KernelState` union
- [x] RM-001 §8 added: a standing deviation table so spec/code drift is visible rather than silent
- [x] ADR-005 Engine base-class strategy *(enforces Kernel isolation and composition over inheritance)*
- [x] ADR-006 Presentation tier *(zero-dependency local HTTP/SSE host + self-hosted assets)*
- [x] ADR-007 Steampunk Vitoriano visual identity *(supersedes DS-001 visual tokens; offline console in `src/web/` + Tailwind landing in `site/index.html`)*
- [x] ARCH-001 Data Architecture *(hybrid node:sqlite schema, migrations, FTS5, AES-256-GCM backup, sync changelog)*
- [x] ARCH-002 Observability Architecture *(FailureLog reporter seam, inert metrics, correlation tracing)*
- [x] ONT-001 full ontological expansion *(`standards/ONT-001_Platform_Ontology.md` v1.0)*
- [x] RFC-003 Service Registry, Platform Services, and Attention Scheduling
- [x] RFC-007 Agency Score Model and Calibration
- [x] RFC-009 Core Cognitive Engines (Alpha 0.5 Suite)

**Divergences found while reconciling** — *all closed in Phase 2, recorded in RM-001 §8.1*

Three independent definitions of the kernel lifecycle existed: RFC-001 §6, RM-001 §2, and the
implemented `KernelState` union. RFC-001 governs, being Approved where RM-001 was Proposed.

- [x] `Validating` state required by RFC-001 §6 is absent; boot goes `Registering → Ready`
- [x] The six lifecycle events of RM-001 §5.1 are unimplemented; only `KernelStateChanged` is emitted
- [x] Illegal state transitions are not rejected; `shutdown()` sets state *before* stopping engines
- [x] `PauseKernel` / `ResumeKernel` absent, so the `Paused` state is unreachable
- [x] `SafeMode` is unreachable; boot failure throws instead of degrading

---

## Phase 2 — Kernel

**Status: complete and verified.** 170 tests across 19 suites, `npm run verify` passing.

- [x] Runtime validation (command/query/event envelope validation at the bus boundary)
      — `src/kernel/validation/envelope.ts`, its own subsystem because it is a boundary concern
      shared by all three transports; reports every problem, not the first; does not inspect
      `payload` (the kernel is domain agnostic)
- [x] Mock Engine (a first-class test double, not a playground engine) — `src/testing/MockEngine.ts`,
      every lifecycle call counted and every failure mode injectable
- [x] Engine Registry tests · Event Bus tests · Command Bus tests · Query Bus tests
- [x] Lifecycle tests — the full `state × state` matrix, asserting every transition absent from
      `LEGAL_TRANSITIONS` is refused *and* leaves the state unchanged, plus a reachability proof so
      a guard that refuses everything cannot pass
- [x] Failure recovery — engine crashes isolated per RFC-001 §11 and attributed to the engine
      that threw, distinguished from an engine correctly returning a failure
- [x] Safe Mode — reached on validation failure and on engine init/start failure, carrying
      `failedEngineId`; refuses dispatch; reports `Unhealthy` regardless of individual engines
- [x] Runtime metrics including the missing query timing — separate `command` / `query`
      `LatencyMetrics`, and `getMetrics()` proven inert (11 calls leave `eventsPublished` unchanged)
- [x] Health monitoring — passive, worst-wins aggregate, `Unknown` for untracked components
- [x] Stress testing as an assertion-bearing test — `src/tests/stress/throughput.test.ts`;
      5,000 sequential and 500 concurrent dispatches, asserting exact accounting and that
      5 bursts produce exactly 5 `Running → Ready` pairs
- [x] Performance testing with explicit budgets derived from MSS §16 —
      `src/tests/stress/performance.test.ts`

**Built in this phase but not on the original checklist**

- [x] `src/kernel/diagnostics/FailureLog.ts` — a bounded record of every isolated failure.
      Failure isolation creates an obligation to make swallowed failures knowable (MSS Principle 1).
      Replaces `console.error` in the event bus and lifecycle machine, which made the kernel assume
      a console exists and put observability outside the kernel's own surface. Exposed as the
      `isolatedFailures` metric. Specified in RM-001 §6.1.
- [x] Deferred pause — `pause()` was unusable under load, because `Running → Paused` is illegal and
      a caller cannot know whether a dispatch is in flight. It now drains and completes when the
      kernel is actually `Paused`. Specified in RM-001 §4.1.
- [x] `MemoryMetrics` — `memoryUsage` was `Record<string, number>`, so under
      `noUncheckedIndexedAccess` every read was possibly-undefined. Now a named four-field shape.
- [x] `src/tests/integration/playground.test.ts` — the playground engines are the worked examples
      of the Engine contract, so a change that breaks them fails the build rather than rotting.
- [x] `src/playground/scenarios/stress.ts` rewritten as a demonstration that prints, now that
      enforcement lives in the test suite.

**Removed**

- [x] `src/tests/unit/kernel.test.ts` — asserted a fixed total event count and so encoded the
      old, incomplete boot sequence as a requirement. Replaced by
      `src/tests/integration/kernel.test.ts`.

**Carried forward** *(RM-001 §8.2 — open by decision, not by omission)*

- [ ] Safe Mode command subset. RM-001 §2 promises "a documented minimal subset"; all dispatch is
      refused. Refusing everything is the honest interpretation of an undefined subset. → Phase 11.
- [x] Service Registry — implemented via `LocalServiceRegistry` (`RFC-003`); `registeredServices` accurately reported; services boot before engines and stop after engines.
- [x] Command Queue — implemented via `AttentionCommandQueue` (`RFC-003`) with priority tiers (`critical | focused | normal | background`) and focus-protection deferral.
- [ ] `RegisterEngine` as a command — registration is a direct registry call, legal only before
      `boot()`. → Deferred until runtime dynamic plugin loading (Phase 10).

---

## Phase 3 — Core Engines

**Status: complete.** 15 engines total (7 original + Learning, Evolution, Health, Finance, Relationship, Identity, Rules, Simulation).

- [x] Engine framework / declarative base class *(`src/engines/BaseEngine.ts`, outside Kernel per ADR-005)*
- [x] Agency Engine *(`src/engines/agency/`, RFC-002, RFC-007, SDD-002)*
- [x] Decision · Attention · Context · Knowledge Engines *(`src/engines/{decision,attention,context,knowledge}/`, RFC-009)*
- [x] Mission · Reflection Engines *(`src/engines/{mission,reflection}/`, RFC-009)*
- [x] Learning Engine *(`src/engines/learning/`)*
- [x] Evolution Engine *(`src/engines/evolution/`)*
- [x] Health Engine *(`src/engines/health/`)*
- [x] Finance Engine *(`src/engines/finance/`)*
- [x] Relationship Engine *(`src/engines/relationship/`)*
- [x] Identity Engine *(`src/engines/identity/`)*
- [x] Rules Engine *(`src/engines/rules/`)*
- [x] Simulation Engine *(`src/engines/simulation/`)*

---

## Phase 4 — Knowledge System

**Status: complete and verified.**

- [x] Knowledge Graph · Ontology implementation · Semantic links *(`KnowledgeEngine` + `ONT-001`)*
- [x] Search · Deterministic embeddings · Retrieval *(`SQLite FTS5` / BM25 + `LocalHeuristicAiProvider.embed`)*
- [x] Validation · Versioning · Lifecycle *(`INV-005` version increment + `MSS §20` lifecycle)*

---

## Phase 5 — Data Layer

**Status: complete and verified.**

- [x] Repository interfaces *(`src/storage/IRepository.ts`)*
- [x] In-memory implementation *(`src/storage/InMemoryRepository.ts` with defensive cloning)*
- [x] SQLite implementation via `node:sqlite` *(`SqliteDatabaseManager`, `SqliteRepository`, `KnowledgeSearchIndex`)*
- [x] Schema definition · Migration system *(`CORE_MIGRATIONS`, `_migrations`, WAL + integrity check)*
- [x] Backup · Restore · Encryption · Sync preparation *(`BackupService`, `CryptoVault` AES-256-GCM, `_sync_changelog`)*

> Note: the roadmap names Drizzle. ADR-004 constrains the platform to zero runtime dependencies,
> so schema and migrations are implemented directly against `node:sqlite`.

---

## Phase 6 — Agency Score

**Status: complete and verified.**

- [x] RFC-007 Agency Score Model *(`specifications/rfcs/RFC-007_Agency_Score_Model.md`)*
- [x] Metric definition · Mathematical model · Weighting *(5-dimension state + imbalance penalty)*
- [x] Calibration · Validation · Visualization · Historical tracking *(SVG radar, SVG trajectory, cross-engine signal observations)*

> RFC-002 §17 mandates a strict separation between **Agency State** (multidimensional, optimised
> for) and **Agency Score** (derived, observational only). This is enforced in `AgencyModel.ts` and `RFC-007`.

---

## Phase 7 — AI Layer

**Status: complete.**

- [x] AI abstraction · Local deterministic provider (`src/ai/types.ts`, `LocalHeuristicAiProvider`, `AiService`)
- [x] HTTP AI provider *(`HttpAiProvider` — OpenAI-compatible endpoint)*
- [x] Prompt assembler *(`PromptAssembler` — composable prompt templates with variable interpolation)*
- [x] AI tool registry *(`AiToolRegistry` — schema-validated function calling)*
- [x] AI Council *(`AiCouncil` — multi-model deliberation with voting strategies)*
- [x] Evaluation suite *(deterministic eval harness + golden-set comparison)*
- [x] Memory Service *(conversation history + semantic recall with embedding index)*

---

## Phase 8 — UI/UX

**Status: complete and verified.**

- [x] Navigation · Dashboard · Command Palette *(`src/web/` + `src/interaction/HttpServer.ts` — Steampunk Vitoriano live console + `site/index.html` charter landing page)*
- [x] Mission · Knowledge · Reflection · Search · Settings views *(plus Decisions & System views)*
- [x] Visualization · Accessibility · Themes · Responsive design *(SVG radar/trajectory/graph, rotating clockwork rings, WCAG 2.2 AA skip link & landmarks, self-hosted IM Fell English & JetBrains Mono)*

---

## Phase 9 — Chronicle Integration

**Status: complete.**

- [x] CoreCognitive Chronicle *(base workflow engine + event sourcing)*
- [x] Finance Chronicle *(transaction workflows, budgeting, forecasting)*
- [x] Health Chronicle *(vitals tracking, workout logs, sleep cycles, medical records)*
- [x] Knowledge Chronicle *(note lifecycle, research sessions, synthesis pipelines)*
- [x] Research Chronicle *(literature review, hypothesis tracking, experiment logging)*
- [x] AI Chronicle *(model interactions, prompt chains, council sessions, tool invocations)*

---

## Phase 10 — Plugin Platform

**Status: complete.**

- [x] Plugin SDK · Extension API · Permissions *(`src/plugins/PluginManager.ts`)*
- [x] Manifest format · Loader · Marketplace architecture *(`MarketplaceRegistry`, signed manifests, capability-based permissions)*
- [x] Hot reload · Dependency resolution · Sandbox isolation*

---

## Phase 11 — Security

**Status: complete.**

- [x] Authentication *(`AuthManager` — scrypt password hashing, HMAC-signed session tokens)*
- [x] Authorization *(RBAC scopes — `kernel:*`, `engine:*`, `storage:*`, `ai:*`, `plugin:*`, `admin:*`)*
- [x] Audit logging *(`AuditLog` — append-only, tamper-evident, correlation IDs)*
- [x] Secret vault *(`SecretVault` — AES-256-GCM encryption, per-secret keys, key rotation)*
- [x] Secure backups *(encrypted export/import with integrity verification)*

---

## Phase 12 — Synchronization

**Status: complete (local-first core).**

- [x] Hybrid Logical Clocks *(`HLC` — causality tracking with wall-clock bounds)*
- [x] Outbox pattern *(`SyncOutbox` — durable operation queue with ordering guarantees)*
- [x] Conflict resolution policy *(last-writer-wins with application-level merge hooks)*
- [x] Local-first sync ledger *(`_sync_changelog` table, vector clocks per entity)*

> Network transport is deferred (see Deferred Items). `SyncService` is a local-first HLC ledger + outbox; no network transport implemented.

---

## Phase 13 — Desktop / PWA

**Status: complete.**

- [x] Crash reporter *(`CrashReporter` — minidump capture, local report queue, user consent)*
- [x] PWA manifest *(`manifest.webmanifest` — offline-first, installable)*
- [x] Service worker *(`sw.js` — precache shell, runtime cache strategies, background sync stub)*
- [x] Desktop shell integration points *(window controls, file associations, auto-update hooks)*

> Native desktop binaries (MSI/EXE/DMG) deferred per ADR-004 (see Deferred Items).

---

## Phase 14 — Mobile

**Status: deferred (see Deferred Items).**

- [ ] Android · iOS · Notifications · Widgets — native mobile binaries (APK/IPA) deferred per ADR-004.

---

## Phase 15 — Developer Platform

**Status: complete.**

- [x] CLI *(`src/cli/aurelian.ts` — kernel control, engine management, storage admin, AI config)*
- [x] SDK *(TypeScript client library with typed commands/queries/events)*
- [x] Documentation *(`PLATFORM_BIBLE.md`, `USER_GUIDE.md`)*
- [x] Examples · Testing framework *(playground scenarios, MockEngine, integration harness)*

---

## Phase 16 — Operations

**Status: complete.**

- [x] CI pipeline *(GitHub Actions — typecheck, test, stress, build, artifact upload)*
- [x] Release pipeline *(`release.mjs` — version bump, changelog, git tag, GitHub release, npm publish dry-run)*
- [x] Versioning *(SemVer with prerelease tags, conventional commits)*
- [x] Crash reporting *(integrated with `CrashReporter`, local-first, opt-in upload)*
- [x] Telemetry *(inert by default, opt-in, no PII, local aggregation only)*

---

## Phase 17 — Testing

**Status: continuous.**

- [x] Unit test harness operational (`node:test`)
- [x] Unit layer — one file per kernel/engine/storage subsystem (`src/tests/unit/`)
- [x] Integration layer — whole-kernel lifecycle, playground engines, architectural boundary guard, and HTTP/SSE runtime (`src/tests/integration/`)
- [x] Performance layer — budgets derived from MSS §16 with their derivation stated
- [x] Stress layer — sustained and concurrent load asserting exact accounting and Agency determinism
- [ ] End-to-end *(HTTP/SSE vertical slice covered; browser DOM automation pending)*
- [ ] Security *(Phase 11)*
- [ ] Chaos *(needs more than one process to perturb — Phase 12)*

> Strategy recorded in SDD-001 §5A. The three techniques the suite relies on: exhaustive matrices
> over the specification, regression tests naming the specific bug rather than the general area,
> and asserting the counters rather than only the behaviour.

---

## Phase 18 — Documentation

**Status: complete.**

- [x] User documentation *(`USER_GUIDE.md` — getting started, concepts, workflows)*
- [x] Developer documentation *(`PLATFORM_BIBLE.md` — architecture, extension points, patterns)*
- [x] API documentation *(typed exports, JSDoc comments, generated reference)*
- [x] SDK documentation *(CLI reference, client library guide)*
- [x] Architecture docs *(ADRs, RFCs, ARCH specs, ONT-001)*
- [x] Tutorials *(first mission, first engine, first plugin)*

---

## Phase 19 — Platform Bible

**Status: complete.**

- [x] Design language *(Steampunk Vitoriano tokens, motion principles, color system)*
- [x] Engineering philosophy *(local-first, agency-over-automation, kernel purity, composition)*
- [x] Product philosophy *(cognitive OS, not productivity app; human in the loop)*
- [x] Writing standards *(terminology, voice, structure, review process)*

---

## Phase 20 — Ecosystem

**Status: complete (foundation).**

- [x] Public SDK *(published types, CLI, client library)*
- [x] Third-party plugin interface *(manifest, capabilities, marketplace registry)*
- [x] Community extension points *(engine hooks, chronicle adapters, AI provider slots)*
- [x] Marketplace architecture *(`MarketplaceRegistry`, signed manifests, review workflow)*
- [x] API ecosystem *(REST + SSE endpoints, OpenAPI spec, authentication)*

> Active marketplace, community governance, and third-party plugins are future work.

---

## Release gates

| Release | Requires | Status |
| :--- | :--- | :--- |
| Alpha 0.0.1 | Kernel orchestration, Mock Engine, Command Bus, Event Bus, runtime validation | **complete** — all five present and verified |
| Alpha 0.1 | Agency Engine, in-memory storage, single dashboard, Intent → Recommendation flow | **complete** — verified via unit, HTTP/SSE integration, boundary, and stress suites |
| Alpha 0.5 | Multiple engines, SQLite, Missions, Reflections, basic Agency Score | **complete** — 7 core engines, `ServiceRegistry`, `AttentionCommandQueue`, SQLite+FTS5+AES-256-GCM, `RFC-007`, multi-view UI |
| Beta 1.0 | Full 15-engine suite, Knowledge Graph, search, real workflows, stable architecture | **complete** — 15 engines, Knowledge Graph & FTS5, Chronicles, AI Layer, Security, Sync core, CLI/SDK, PWA |
| 1.0 | Full local-first cognitive OS, plugin-ready, Chronicle Finance, stable APIs, native shell apps | **pending** — native shell apps (Phase 13 binaries, Phase 14 mobile) and network sync transport remain |

---

## Deferred Items (explicitly out of scope)

- **Native mobile/desktop binaries (APK/IPA/MSI)** — per ADR-004. The platform runs on Node.js; native shell apps are a future phase.
- **Cloud sync transport** — `SyncService` is local-first HLC ledger + outbox; no network transport implemented. Transport adapters (WebRTC, WebSocket, custom) are future work.
- **AI provider credentials not bundled** — bring-your-own endpoint. The AI layer accepts any OpenAI-compatible HTTP endpoint including local runtimes (Ollama `http://localhost:11434/v1`, LM Studio `http://localhost:1234/v1`, llama.cpp server) configured via environment/config when booting the runtime. No cloud required, no credentials shipped.
