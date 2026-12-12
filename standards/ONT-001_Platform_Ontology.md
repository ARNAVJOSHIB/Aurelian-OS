# ONT-001: Platform Ontology

**Status:** Approved
**Version:** 1.0
**Standard ID:** ONT-001
**Governed by:** MSS v1.0 (§10, §11, §14, §20), ARCH-000, STD-001

---

## 1. Scope

Defines the canonical entity hierarchy, relationships, lifecycle states, and structural invariants for all domain objects in the AURELIAN Platform. `ONT-001` is the single source of truth for database schemas (`ARCH-001`), Kernel envelopes, engine interfaces, and UI projections.

---

## 2. Core Invariants (`MSS §14`, `§20`)

* **INV-004 (Identity):** Every entity carries a globally unique string `id` (`UUID` or deterministic URI).
* **INV-005 (Versioning):** Every mutating entity carries `version: number` (monotonically incremented on change), `createdAt: number`, and `updatedAt: number`.
* **Lifecycle (`MSS §20`):** Domain knowledge, mission, and decision entities expose an explicit `lifecycleStatus` drawn from `Draft | Review | Approved | Active | Deprecated | Archived`.

---

## 3. Canonical Entity Hierarchy

```text
Human (Root Subject)
├── Identity            (local profile, operating preferences, non-cloud keys)
├── ContextSession      (active cognitive mode, focus block, attention budget)
├── AgencyStateSnapshot (multidimensional capacity vector + derived AgencyScore)
│   ├── Observation     (dimension, signal, intensity, evidence summary)
│   ├── Constraint      (detected bottleneck linked to evidenceIds)
│   └── Intervention    (advisory action, rationale, alternatives, user decision)
├── Mission             (long-term strategic objective)
│   ├── Project         (finite body of work advancing a Mission)
│   │   └── Task        (smallest executable action; belongs to Project/Mission)
│   └── Reflection      (structured review, expected vs actual, distilled lessons)
├── Decision            (recorded choice among >=2 alternatives with rationale & confidence)
├── KnowledgeItem       (verified reusable knowledge: fact, principle, heuristic, note)
│   ├── KnowledgeLink   (typed directed edge: supports | contradicts | refines | applies_to | derived_from)
│   └── Insight         (synthesized relationship discovered across KnowledgeItems)
└── SyncChangelogEntry  (append-only mutation journal for Phase 12 conflict-tolerant sync)
```

---

## 4. Entity Contracts

| Entity | Owning Subsystem | Primary Key & Foreign Links | Core Semantic Fields |
| :--- | :--- | :--- | :--- |
| `Observation` | Agency Engine | `id`, `correlationId?` | `dimension`, `signal`, `intensity`, `summary`, `tags`, `timestamp` |
| `AgencyStateSnapshot` | Agency Engine | `id` | `status`, `dimensions` (5-axis), `derivedScore`, `confidence`, `assessedAt` |
| `Constraint` | Agency Engine | `id`, `evidenceIds[]` | `code`, `dimension`, `severity`, `active`, `detectedAt` |
| `Intervention` | Agency Engine | `id`, `constraintId`, `evidenceIds[]` | `targetDimension`, `title`, `rationale`, `alternatives[]`, `status`, `advisory` |
| `Mission` | Mission Engine | `id` | `title`, `purpose`, `horizon`, `lifecycleStatus`, `progress` |
| `Project` | Mission Engine | `id`, `missionId` | `title`, `outcomeCriterion`, `lifecycleStatus`, `progress` |
| `Task` | Mission Engine | `id`, `projectId`, `missionId?` | `title`, `status`, `priority`, `energyCost`, `completedAt?` |
| `Decision` | Decision Engine | `id`, `missionId?`, `evidenceIds[]` | `prompt`, `alternatives[]`, `chosenAlternativeId?`, `rationale`, `confidence`, `reversibility`, `status` |
| `AttentionAllocation` | Attention Engine | `id`, `sessionId?`, `targetEntityId?` | `mode`, `cognitiveLoad`, `focusDurationMs`, `interruptions`, `budgetRemaining` |
| `ContextState` | Context Engine | `id` | `operatingMode`, `activeFocus`, `activeMissionId?`, `activeGoal?`, `environmentSignals` |
| `Reflection` | Reflection Engine | `id`, `subjectId?`, `missionId?` | `period`, `expectedOutcome`, `actualOutcome`, `lessons[]`, `extractedKnowledgeIds[]` |
| `KnowledgeItem` | Knowledge Engine | `id`, `sourceId?` | `title`, `kind`, `content`, `tags[]`, `confidence`, `lifecycleStatus`, `version` |
| `KnowledgeLink` | Knowledge Engine | `id`, `fromId`, `toId` | `relation`, `rationale`, `strength`, `createdAt` |

---

## 5. Boundary Mapping

1. `ONT-001` defines domain entities; the **Cognitive Kernel** (`src/kernel/`) remains strictly unaware of every entity in §4.
2. Persisted tables in `ARCH-001` mirror the owning entities cleanly via hybrid relational columns (for deterministic indexing/foreign keys) and versioned JSON envelopes (for forward-compatible attributes).
3. Cross-entity references use explicit string identifiers (`missionId`, `evidenceIds[]`) resolved through Kernel Queries or shared Platform Services (`RFC-003`), never direct in-memory object references across engine boundaries.
