# SDD-002: Agency Engine and In-Memory Repository Design

**Status:** Approved
**Version:** 1.0 (Alpha 0.1 Vertical Slice)
**SDD ID:** SDD-002
**Governed by:** RFC-002 (Agency Engine), ARCH-000 (Platform Architecture), ADR-003 (Agency Over Automation), ADR-004 (Zero-Dependency Node-Native Runtime), ADR-005 (Engine Base-Class Strategy)

---

## 1. Subsystem Focus

Defines the implementation architecture for:

1. **In-Memory Persistence (`src/storage/`):** Generic `IRepository<T>` contract and `InMemoryRepository<T>` implementation required by `AGENTS.md` for Alpha 0.1.
2. **Engine Adapter (`src/engines/BaseEngine.ts`):** Lightweight optional lifecycle and fallback adapter outside `src/kernel/`.
3. **Agency Engine (`src/engines/agency/`):** First cognitive engine operationalizing `RFC-002` — evaluating multidimensional **Agency State**, computing observational **Agency Score**, detecting **Constraints**, generating non-coercive **Interventions** with alternatives and rationale, awaiting human decisions, and publishing immutable domain events.

---

## 2. Technology Stack

Per `ADR-004`:

* **Language & Runtime:** TypeScript compiled/checked with `tsc --noEmit` (`erasableSyntaxOnly: true`, `verbatimModuleSyntax: true`) and executed directly by Node `>=24` via native type-stripping with explicit `.ts` relative imports.
* **Dependencies:** Zero runtime dependencies (`node:crypto` only for deterministic/UUID identifiers).
* **Testing:** `node:test` and `node:assert/strict`.

---

## 3. High-Level Architecture & Boundaries

```text
UI (src/web/)
  │  HTTP + SSE
  ▼
Interaction Layer (src/interaction/)
  │  Command / Query / Event
  ▼
AurelianKernel (src/kernel/core/)   ──[domain-agnostic orchestration]──
  │  CommandBus / QueryBus / EventBus
  ▼
AgencyEngine (src/engines/agency/AgencyEngine.ts)
  ├── composes ──► AgencyModel (pure deterministic cognition)
  └── composes ──► AgencyStore (IRepository<T> backed by InMemoryRepository<T>)
```

### 3.1 Boundary Guarantees
* `src/kernel/**` never imports from `src/engines/**`, `src/storage/**`, or `src/interaction/**`.
* `AgencyEngine` never imports `AurelianKernel` or other engines; it receives `Command` / `Query` envelopes and returns `CommandResult` (with `events`) / `QueryResult` (read-only).
* `AurelianKernel.commandBus.dispatch()` publishes `result.events` returned by an engine onto `kernel.eventBus` so subscribers (including the Interaction Layer SSE bridge) receive domain events (`AgencyAssessed`, `InterventionRecommended`, etc.) alongside `IntentDispatched`.

---

## 4. Interfaces & Data Schemas

### 4.1 Repository Contract (`src/storage/`)
* `IRepository<T extends { id: string }>`:
  * `getById(id: string): Promise<T | null>`
  * `getAll(): Promise<T[]>`
  * `save(entity: T): Promise<void>`
  * `delete(id: string): Promise<boolean>`
* `InMemoryRepository<T>`: Stores cloned snapshots in a `Map<string, T>` via `structuredClone` so external mutation of returned or saved objects cannot silently corrupt persisted state.

### 4.2 Strict Separation: Agency State vs. Agency Score (`RFC-002` §17)
To guard against Goodhart's Law (`INV-008`), **Agency State** is the primary multidimensional representation optimized by the engine, while **Agency Score** is derived purely for observation:

```text
AgencyDimensions (each bounded [0, 1]):
  clarity    — goal and decision clarity
  execution  — conversion of commitments/intentions into outcomes
  attention  — focus preservation and inverse cognitive load
  learning   — reflection, synthesis, and adaptation rate
  autonomy   — self-directed decision ownership vs reactive drift
```

* **`AgencyScore` (`0..100`):** Deterministic weighted composite derived on demand from `AgencyDimensions` (`round((0.22*clarity + 0.24*execution + 0.22*attention + 0.16*learning + 0.16*autonomy) * 100)`). Never stored as a mutable target; never penalized when a user rejects a recommendation (`ADR-003`).
* **`AssessmentConfidence` (`0..1`):** Derived from evidence count, dimension coverage (`coveredDimensions / 5`), and observation recency. Per `RFC-002` §16, missing evidence lowers confidence and populates explicit `missingDimensions` and `uncertaintyNotes` rather than halting execution or fabricating certainty.

### 4.3 Behavioral Pipeline (`RFC-002` §8)
`Observe` (`RegisterObservation`) → `Assess` (`AssessAgency`) → `Identify Constraints` → `Generate Alternatives` → `Recommend` (`InterventionRecommended`) → `Await User Action` (mandatory pause) → `Evaluate Outcome` (`EvaluateIntervention`) → `Publish Results` (`InterventionAccepted` / `InterventionRejected`, `AgencyChanged`, `AgencyTrendUpdated`).

### 4.4 Commands (`RFC-002` §11)
| Command Type | Payload | Behavior & Events |
| :--- | :--- | :--- |
| `RegisterObservation` | `{ dimension, signal, summary, intensity?, source?, tags? }` | Validates and persists an `Observation` (`positive`, `negative`, or `neutral` impact with intensity `0..1`). Emits `ObservationRegistered`. |
| `AssessAgency` | `{ focusContext?, note? }` | Reads observations & intervention outcomes; computes `AgencyState`, `AgencyScore`, `Confidence`, `Constraints`, and non-coercive `Interventions` (each with `rationale`, `evidenceIds`, and `>=2` `alternatives`). Persists new assessment & trend point. Emits `AgencyAssessed`, plus `InterventionRecommended` (per new recommendation), `AgencyChanged` (if state/score shifted), `AgencyTrendUpdated`. |
| `EvaluateIntervention` | `{ interventionId, decision: 'accept' \| 'reject' \| 'complete', note?, outcomeImpact? }` | Enforces `Await User Action`. Transitions recommendation status. `accept` emits `InterventionAccepted`; `reject` emits `InterventionRejected` without score penalty; `complete` records outcome evidence, updates assessment/trend, and emits `AgencyAssessed` / `AgencyChanged` / `AgencyTrendUpdated`. |
| `RecalculateAgency` | `{ reason? }` | Re-runs deterministic calculation from persisted observations and outcomes. Emits `AgencyChanged` (if delta) and `AgencyTrendUpdated`. |

### 4.5 Queries (`RFC-002` §12, strictly read-only)
| Query Type | Output Shape |
| :--- | :--- |
| `CurrentAgencyState` | `{ state, updatedAt, observationCount, activeConstraintCount, activeInterventionCount }` |
| `CurrentAgencyScore` | `{ score, confidence, basis: 'derived-observational', dimensions }` |
| `HistoricalAgencyTrend` | `{ trend: 'improving' \| 'stable' \| 'declining' \| 'insufficient_data', delta, points }` |
| `ActiveConstraints` | `{ constraints }` |
| `RecommendedInterventions` | `{ interventions }` |
| `AssessmentConfidence` | `{ confidence, observationCount, coveredDimensions, missingDimensions, uncertainty }` |

---

## 5. Error Handling & Logging

* Unknown command or query types fall through cleanly to `BaseEngine` returning `{ success: false, error }`.
* Invalid command payloads (e.g., unknown dimension, invalid signal, missing `interventionId`, illegal intervention status transition such as rejecting an already-completed intervention) return `{ success: false, events: [], error }` rather than throwing uncaught exceptions; fatal internal invariants are isolated by `LocalCommandBus` / `AurelianKernel`.
* Missing historical data never throws: `AssessAgency` and all queries succeed with explicit low-confidence markers (`confidence` proportional to available evidence, `trend: 'insufficient_data'`).
* Correlation traceability (`RFC-001` §12): every emitted `Event` propagates `command.metadata.correlationId`.
