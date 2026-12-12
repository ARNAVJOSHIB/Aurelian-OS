# RFC-009: Core Cognitive Engines (Alpha 0.5 Suite)

**Status:** Approved
**Version:** 1.0
**RFC ID:** RFC-009
**Governed by:** ARCH-000 (§6.5, §7, §8), ADR-003, ADR-005, ONT-001

---

## 1. Purpose

Specifies the behavioral contracts (Commands, Queries, Events, State Models, and Non-Coercive Invariants) for the six Alpha 0.5 Core Cognitive Engines joining `AgencyEngine`:
1. **Decision Engine** (`engine:decision`)
2. **Attention Engine** (`engine:attention`)
3. **Context Engine** (`engine:context`)
4. **Mission Engine** (`engine:mission`)
5. **Reflection Engine** (`engine:reflection`)
6. **Knowledge Engine** (`engine:knowledge`)

Every engine strictly follows `ARCH-000 §8`: zero direct engine-to-engine imports; all interactions flow through Kernel `Command`, `Query`, `Event`, and injected `IRepository<T>` / `PlatformService` seams.

---

## 2. Decision Engine (`engine:decision`)

* **Purpose:** Treats decisions as first-class versioned artifacts (`MSS §10`, `DS-001 §28`) requiring explicit alternatives (`>=2`), evidence traceability, reversibility classification, and rationale before commitment (`ADR-003`, `INV-002`).
* **Commands:**
  * `CreateDecision`: `{ prompt, alternatives[{ title, pros, cons, risk }], reversibility: 'reversible' | 'hard_to_reverse' | 'irreversible', evidenceIds?, missionId?, confidence? }` → emits `DecisionCreated`.
  * `CommitDecision`: `{ decisionId, chosenAlternativeId, rationale, confidence? }` → transitions `under_review -> decided`, emits `DecisionCommitted`.
  * `ReviewDecisionOutcome`: `{ decisionId, actualOutcome, qualityScore (0..1), lessons? }` → records post-hoc evaluation (`decided -> reviewed`), emits `DecisionReviewed`.
* **Queries:** `ListDecisions`, `GetDecision`, `PendingDecisions`.

---

## 3. Attention Engine (`engine:attention`)

* **Purpose:** Protects human attention as the highest platform resource (`MSS Principle 4`, `DS-001 §26`). Tracks focus sessions, interruption counts, cognitive load budgets, and recommends focus protection without enforcing lockouts.
* **Commands:**
  * `StartFocusSession`: `{ label, targetMinutes, missionId?, mode? }` → emits `FocusSessionStarted`.
  * `RecordInterruption`: `{ sessionId, source, severity }` → increments load, emits `InterruptionRecorded`.
  * `CompleteFocusSession`: `{ sessionId, completedNaturally, note? }` → closes active session, updates daily attention budget, emits `FocusSessionCompleted`.
  * `SetAttentionBudget`: `{ maxConcurrentCommitments, dailyDeepWorkTargetMinutes }` → emits `AttentionBudgetUpdated`.
* **Queries:** `CurrentFocusState`, `AttentionMetrics`, `FocusSessionHistory`.

---

## 4. Context Engine (`engine:context`)

* **Purpose:** Owns the active **Cognitive State** and **Cognitive Session** (`RFC-001 §5`, `RM-001 §6`) — managing operating modes (`MSS §24`: `Normal | Deep Work | Learning | Recovery | Planning | Reflection | Focus Mode | Offline Mode`), active focus anchor, active mission pointer, and working-memory notes without leaking domain state into the Kernel.
* **Commands:**
  * `SetOperatingMode`: `{ mode, reason? }` → emits `OperatingModeChanged`.
  * `SetActiveFocus`: `{ focusLabel, missionId?, projectId?, workingMemoryNotes? }` → emits `CognitiveContextUpdated`.
  * `PushWorkingMemory`: `{ key, value, ttlMs? }` → emits `WorkingMemoryUpdated`.
* **Queries:** `CurrentCognitiveContext`, `WorkingMemorySnapshot`.

---

## 5. Mission Engine (`engine:mission`)

* **Purpose:** Manages hierarchical execution (`ONT-001`: `Mission -> Project -> Task`) with `MSS §20` lifecycle transitions (`Draft -> Review -> Approved -> Active -> Deprecated -> Archived`) and transparent progress rollups without gamified compulsion.
* **Commands:**
  * `CreateMission`: `{ title, purpose, horizon? }` → emits `MissionCreated`.
  * `CreateProject`: `{ missionId, title, outcomeCriterion }` → emits `ProjectCreated`.
  * `CreateTask`: `{ projectId, title, priority?, energyCost? }` → emits `TaskCreated`.
  * `UpdateTaskStatus`: `{ taskId, status: 'pending' | 'in_progress' | 'completed' | 'deferred' }` → recalculates Project & Mission progress atomically, emits `TaskStatusUpdated` (and `MissionProgressUpdated`).
  * `TransitionMissionLifecycle`: `{ missionId, lifecycleStatus }` → enforces valid `MSS §20` transitions, emits `MissionLifecycleChanged`.
* **Queries:** `ListMissions`, `GetMissionHierarchy`, `ActiveCommitments`.

---

## 6. Reflection Engine (`engine:reflection`)

* **Purpose:** Structures post-action and periodic reviews so lived experience compounds into reusable wisdom (`MSS Principle 5`).
* **Commands:**
  * `RecordReflection`: `{ period: 'session' | 'daily' | 'weekly' | 'project', subjectTitle, expectedOutcome, actualOutcome, lessons[], subjectId?, missionId? }` → emits `ReflectionRecorded`.
  * `PromoteLessonToKnowledge`: `{ reflectionId, lessonIndex }` → validates and emits `LessonPromotionRequested` (which the Interaction coordinator routes cleanly to `KnowledgeEngine` via `AddKnowledgeItem` — zero direct engine calls!).
* **Queries:** `ListReflections`, `ReflectionSummary`.

---

## 7. Knowledge Engine (`engine:knowledge`)

* **Purpose:** Implements the Phase 4 **Knowledge System** (`ONT-001` `KnowledgeItem`, `KnowledgeLink`, `Insight`) with typed semantic graph edges, versioning (`INV-005`), lifecycle governance (`MSS §20`), and deterministic local retrieval (SQLite `FTS5` / BM25 token scoring when running in-memory).
* **Commands:**
  * `AddKnowledgeItem`: `{ title, kind: 'fact' | 'principle' | 'heuristic' | 'note' | 'insight', content, tags?, confidence?, sourceId? }` → emits `KnowledgeItemCreated`.
  * `UpdateKnowledgeItem`: `{ id, title?, content?, tags?, confidence?, lifecycleStatus? }` → increments `version`, emits `KnowledgeItemUpdated`.
  * `LinkKnowledge`: `{ fromId, toId, relation: 'supports' | 'contradicts' | 'refines' | 'applies_to' | 'derived_from', rationale, strength? }` → prevents self-loops, emits `KnowledgeLinked`.
* **Queries:**
  * `SearchKnowledge`: `{ query, kind?, limit? }` → deterministic ranked local retrieval (`<100ms` budget per `MSS §16`).
  * `GetKnowledgeGraph`: `{ rootId?, depth? }` → returns nodes and typed semantic edges.
  * `GetKnowledgeItem`: `{ id }`.
