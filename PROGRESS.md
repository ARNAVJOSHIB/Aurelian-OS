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
| Unit + integration tests | `npm test` | passing |
| Combined gate | `npm run verify` | passing |
| Stress scenario | `npm run stress` | passing |
| Distribution build | `npm run build` | passing |

Runtime dependencies: **0**. Dev dependencies: **2** (`typescript`, `@types/node`).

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

**Known debt raised by this phase**

- [ ] Query latency is not recorded. `averageDispatchTime` / `peakDispatchTime` cover commands
      only. The query bus previously started a timer it never read. → Phase 2.
- [ ] `SDD-001` §4 describes a `contracts/` + `bus/` layout the code does not use. → Phase 1.
- [ ] `RM-001` §2 omits the `Paused` and `SafeMode` states the code implements. → Phase 1.

---

## Phase 1 — Platform Architecture

**Status: in progress.**

- [x] ADR-001 Why a Human Operating System
- [x] ADR-002 Why Local First
- [x] ADR-003 Why Agency Over Automation
- [x] ADR-004 Zero-Dependency Node-Native Runtime
- [x] ARCH-000 Platform Architecture
- [x] RFC-001 Cognitive Kernel
- [x] RFC-002 Agency Engine
- [x] RM-001 Kernel Runtime Model *(v1.1 — reconciled)*
- [x] SDD-001 Kernel Design *(v1.1 — reconciled)*
- [x] Reconcile SDD-001 §4 with the implemented directory layout
- [x] Reconcile RM-001 §2 with the implemented `KernelState` union
- [x] RM-001 §8 added: a standing deviation table so spec/code drift is visible rather than silent
- [ ] ARCH-001 Data Architecture *(gates Phase 5)*
- [ ] ARCH-002 Observability Architecture
- [ ] ADR-005 Engine base-class strategy *(gates Phase 3)*
- [ ] ONT-001 full ontological expansion (currently a stub; gates Phase 4/5 schema)

**Divergences found while reconciling** *(all now tracked in RM-001 §8, resolution Phase 2)*

Three independent definitions of the kernel lifecycle existed: RFC-001 §6, RM-001 §2, and the
implemented `KernelState` union. RFC-001 governs, being Approved where RM-001 was Proposed.

- [ ] `Validating` state required by RFC-001 §6 is absent; boot goes `Registering → Ready`
- [ ] The six lifecycle events of RM-001 §5.1 are unimplemented; only `KernelStateChanged` is emitted
- [ ] Illegal state transitions are not rejected; `shutdown()` sets state *before* stopping engines
- [ ] `PauseKernel` / `ResumeKernel` absent, so the `Paused` state is unreachable
- [ ] `SafeMode` is unreachable; boot failure throws instead of degrading

---

## Phase 2 — Kernel

**Status: not started.**

- [ ] Runtime validation (command/query/event envelope validation at the bus boundary)
- [ ] Mock Engine (a first-class test double, not a playground engine)
- [ ] Engine Registry tests
- [ ] Event Bus tests
- [ ] Command Bus tests
- [ ] Lifecycle tests
- [ ] Failure recovery
- [ ] Safe Mode
- [ ] Runtime metrics (including the missing query timing)
- [ ] Health monitoring
- [ ] Stress testing (as an assertion-bearing test, not a console script)
- [ ] Performance testing (with explicit budgets from MSS §16)

---

## Phase 3 — Core Engines

**Status: not started.** 15 engines. Each requires ADR, ARCH, RFC, PRD, RM, SDD, tests, implementation.

- [ ] Engine framework / base class *(prerequisite for all of the below)*
- [ ] Agency Engine *(next per `AGENTS.md`; RFC-002 already approved)*
- [ ] Decision · Attention · Context · Learning · Knowledge Engines
- [ ] Mission · Reflection · Evolution · Health Engines
- [ ] Finance · Relationship · Identity · Rules · Simulation Engines

---

## Phase 4 — Knowledge System

**Status: not started.**

- [ ] Knowledge Graph · Ontology implementation · Semantic links
- [ ] Search · Embeddings · Retrieval
- [ ] Validation · Versioning · Lifecycle

---

## Phase 5 — Data Layer

**Status: not started.** Unblocked: `node:sqlite` verified available.

- [ ] Repository interfaces
- [ ] In-memory implementation *(required by `AGENTS.md` for Alpha 0.1)*
- [ ] SQLite implementation via `node:sqlite`
- [ ] Schema definition · Migration system
- [ ] Backup · Restore · Encryption · Sync preparation

> Note: the roadmap names Drizzle. ADR-004 constrains the platform to zero runtime dependencies,
> so schema and migrations are to be implemented directly against `node:sqlite`. Adopting Drizzle
> would require a superseding ADR.

---

## Phase 6 — Agency Score

**Status: not started.** Depends on Phase 3 (Agency Engine) and Phase 5.

- [ ] RFC-007 Agency Score Model *(referenced by RFC-002 §17, does not yet exist)*
- [ ] Metric definition · Mathematical model · Weighting
- [ ] Calibration · Validation · Visualization · Historical tracking

> RFC-002 §17 mandates a strict separation between **Agency State** (multidimensional, optimised
> for) and **Agency Score** (derived, observational only). This must be preserved in the model.

---

## Phase 7 — AI Layer

**Status: not started.**

- [ ] AI abstraction · Providers · Prompt framework
- [ ] Memory · Context assembly · Tool calling
- [ ] AI Council · Safety · Explainability · Evaluation

---

## Phase 8 — UI/UX

**Status: not started.**

- [ ] Navigation · Dashboard · Command Palette
- [ ] Mission · Knowledge · Reflection · Search · Settings views
- [ ] Visualization · Accessibility · Themes · Responsive design

---

## Phase 9 — Chronicle Integration

**Status: not started.**

- [ ] Chronicle Finance · Research · AI · Health · Knowledge

---

## Phase 10 — Plugin Platform

**Status: not started.**

- [ ] Plugin SDK · Extension API · Permissions
- [ ] Manifest format · Loader · Marketplace architecture

---

## Phase 11 — Security

**Status: not started.**

- [ ] Authentication · Encryption · Secrets
- [ ] Audit logging · Permission model · Secure backups

---

## Phase 12 — Synchronization

**Status: not started.**

- [ ] Local-first sync · Conflict resolution · Offline queue · Multi-device

---

## Phase 13 — Desktop

**Status: not started.**

- [ ] Desktop shell · Auto-update · Installer · File associations

---

## Phase 14 — Mobile

**Status: not started.**

- [ ] Android · iOS · Notifications · Widgets

---

## Phase 15 — Developer Platform

**Status: not started.**

- [ ] SDK · CLI · Documentation · Examples · Testing framework

---

## Phase 16 — Operations

**Status: not started.**

- [ ] CI/CD · Release pipeline · Versioning · Crash reporting · Telemetry

---

## Phase 17 — Testing

**Status: continuous.**

- [x] Unit test harness operational (`node:test`)
- [ ] Integration · End-to-end · Performance · Security · Stress · Chaos

---

## Phase 18 — Documentation

**Status: not started.**

- [ ] User · Developer · API · SDK · Architecture docs · Tutorials

---

## Phase 19 — Platform Bible

**Status: not started.**

- [ ] Design language · Engineering philosophy · Product philosophy
- [ ] Writing standards · Review process

---

## Phase 20 — Ecosystem

**Status: not started.**

- [ ] Public SDK · Third-party plugins · Community extensions · Marketplace · API ecosystem

---

## Release gates

| Release | Requires | Status |
| :--- | :--- | :--- |
| Alpha 0.0.1 | Kernel orchestration, Mock Engine, Command Bus, Event Bus, runtime validation | partial — buses and orchestration exist; Mock Engine and runtime validation outstanding |
| Alpha 0.1 | Agency Engine, in-memory storage, single dashboard, Intent → Recommendation flow | not started |
| Alpha 0.5 | Multiple engines, SQLite, Missions, Reflections, basic Agency Score | not started |
| Beta 1.0 | Knowledge Graph, search, real workflows, stable architecture | not started |
| 1.0 | Full local-first cognitive OS, plugin-ready, Chronicle Finance, stable APIs | not started |
