# AURELIAN OS — API Reference

Authoritative reference for Kernel primitives, all 15 Cognitive Engines, Platform Services, HTTP/SSE/PWA endpoints, and CLI/operations tools (`RFC-001`, `RFC-002`, `RFC-009`, `RFC-010`, `HttpServer.ts`).

---

## 1. Kernel Primitives & Lifecycle (`src/kernel/`)

### Messaging Envelopes

* **`Command<T>`:** `{ id, type, payload: T, metadata: { correlationId, causationId?, source, createdAt, priority?: 'critical' | 'focused' | 'normal' | 'background' } }` → `Promise<CommandResult>` (`{ success, events, output?, error? }`).
* **`Query<T>`:** `{ id, type, payload: T, metadata }` → `Promise<QueryResult>` (`{ success, output?, error? }`).
* **`Event<T>`:** `{ id, type, payload: T, timestamp, correlationId? }`.

### Lifecycle States & Kernel Events

* **`KernelStates`:** `Shutdown`, `Booting`, `Configuring`, `Registering`, `Validating`, `Ready`, `Running`, `Paused`, `SafeMode`.
* **`KernelEvents`:** `KernelBooted`, `ServiceRegistered`, `EngineRegistered`, `EngineUnregistered` (`RFC-010 §1`), `IntentDispatched`, `KernelShutdown`, `KernelEnteredSafeMode`, `KernelStateChanged`.
* **Kernel Runtime Commands (`RFC-010 §1`):**
  * `RegisterEngine` — dynamically validates, initializes/starts (if booted), tracks health, and registers an engine.
  * `UnregisterEngine` — stops/disposes, untracks health, and removes an engine.
* **`SafeMode` Diagnostic Subset (`RFC-010 §1`):** `SafeModeDiagnostics`, `KernelHealthQuery`, `VerifyIntegrity`, `BackupSnapshot`, `RecoveryShutdown` (all other types fail with `KernelNotReadyError`).

---

## 2. Cognitive Engines Reference (15 Engines)

### Core Suite (Phase 3 Alpha 0.5 — `RFC-002`, `RFC-009`)

| Engine ID | Commands | Queries | Events |
| :--- | :--- | :--- | :--- |
| `engine:agency` | `RegisterObservation`, `AssessAgency`, `EvaluateIntervention`, `RecalculateAgency` | `CurrentAgencyState`, `CurrentAgencyScore`, `HistoricalAgencyTrend`, `ActiveConstraints`, `RecommendedInterventions`, `AssessmentConfidence` | `ObservationRegistered`, `AgencyAssessed`, `AgencyChanged`, `InterventionRecommended`, `InterventionAccepted`, `InterventionRejected`, `InterventionCompleted`, `AgencyTrendUpdated` |
| `engine:decision` | `CreateDecision`, `CommitDecision`, `ReviewDecisionOutcome` | `ListDecisions`, `GetDecision`, `PendingDecisions` | `DecisionCreated`, `DecisionCommitted`, `DecisionReviewed` |
| `engine:attention` | `StartFocusSession`, `RecordInterruption`, `CompleteFocusSession`, `SetAttentionBudget` | `CurrentFocusState`, `AttentionMetrics`, `FocusSessionHistory` | `FocusSessionStarted`, `InterruptionRecorded`, `FocusSessionCompleted`, `AttentionBudgetUpdated` |
| `engine:context` | `SetOperatingMode`, `SetActiveFocus`, `PushWorkingMemory` | `CurrentCognitiveContext`, `WorkingMemorySnapshot` | `OperatingModeChanged`, `CognitiveContextUpdated`, `WorkingMemoryUpdated` |
| `engine:mission` | `CreateMission`, `CreateProject`, `CreateTask`, `UpdateTaskStatus`, `TransitionMissionLifecycle` | `ListMissions`, `GetMissionHierarchy`, `ActiveCommitments` | `MissionCreated`, `ProjectCreated`, `TaskCreated`, `TaskStatusUpdated`, `MissionProgressUpdated`, `MissionLifecycleChanged` |
| `engine:reflection` | `RecordReflection`, `PromoteLessonToKnowledge` | `ListReflections`, `ReflectionSummary` | `ReflectionRecorded`, `LessonPromotionRequested` |
| `engine:knowledge` | `AddKnowledgeItem`, `UpdateKnowledgeItem`, `LinkKnowledge` | `SearchKnowledge`, `GetKnowledgeGraph`, `GetKnowledgeItem` | `KnowledgeItemCreated`, `KnowledgeItemUpdated`, `KnowledgeLinked` |

### Platform Completion Suite (Phase 3 Completion — `RFC-010 §2`)

| Engine ID | Commands | Queries | Responsibility |
| :--- | :--- | :--- | :--- |
| `engine:learning` | `AddLearningTopic`, `RecordPracticeSession`, `ReviewRecallItem` | `LearningProgressQuery` | Skill modules, deliberate practice, spaced recall, mastery |
| `engine:evolution` | `CreateExperiment`, `LogExperimentResult`, `RecordHabitTick` | `EvolutionSummaryQuery` | Self-experiments, hypotheses, habit cadence, verdicts |
| `engine:health` | `LogHealthMetric`, `LogRecoveryCheck` | `HealthStatusQuery` | Sleep, energy, movement, biometrics, burnout risk |
| `engine:finance` | `RecordFinanceEntry`, `SetReserveSnapshot` | `FinanceOverviewQuery` | Local ledger, monthly burn vs reserve, runway, sovereignty index |
| `engine:relationship` | `UpsertContact`, `LogRelationshipTouch` | `RelationshipNetworkQuery` | Trusted contacts, interaction cadence, reciprocity balance |
| `engine:identity` | `DefineCoreValue`, `CheckValueAlignment` | `IdentityCharterQuery` | Declared core values, principles, alignment checks |
| `engine:rules` | `UpsertOperatingRule`, `EvaluateOperatingRules` | `ListOperatingRulesQuery` | Conditional personal operating heuristics & evaluation |
| `engine:simulation` | `RunCounterfactualSimulation` | `ListSimulationsQuery` | Counterfactual trajectory, runway & capacity stress tests |

---

## 3. Platform Services, Chronicles, AI, Security, Sync & Host

* **Platform Services (`RFC-003`, `RFC-010 §3`):** `service:storage` (`StorageService`), `service:ai` (`AiService`), `service:memory` (`MemoryService` — `remember`, `recall`, `summarizeWindow`).
* **Chronicles (`RFC-010 §4`):** `CoreCognitiveChronicle`, `FinanceChronicle`, `HealthChronicle`, `KnowledgeChronicle`, `ResearchChronicle`, `AiChronicle`.
* **AI Layer (`src/ai/`):** `LocalHeuristicAiProvider`, `HttpAiProvider` (Ollama / OpenAI-compatible with offline fallback), `PromptAssembler`, `scrubSensitiveText`, `AiToolRegistry`, `AiCouncil`, `evaluateAiResponse`.
* **Plugins (`RFC-010 §5`):** `PluginManager` commands `InstallPlugin`, `UnloadPlugin`; query `ListPluginsQuery`.
* **Security (`RFC-010 §6`):** `AuthManager` (`scryptSync` + HMAC-SHA256 bearer tokens, `open-local | token-required`), `SecretVault` (AES-256-GCM), `AuditLog` (`verifyChain()`), `PermissionGuard` (`read`, `write`, `admin`, `sync`, `plugin`).
* **Sync (`RFC-010 §7`):** `SyncService` HLC delta batching, `sync_outbox`, `sync_conflicts`, command `ResolveSyncConflict`.
* **Host & Telemetry (`src/platform/`):**
  * `CrashReporter`: rotating JSONL logger (`asReporter()`, `attachTo()`, `report()`, `captureError()`, `listCrashReports()`, `redactSensitiveText()`).
  * `desktop.ts`: `detectHostCapabilities()`, `generateLauncherScript()`, `generateFileAssociationManifest()`, `createSignedReleaseManifest()`, `verifySignedReleaseManifest()`.

---

## 4. HTTP, SSE & PWA Endpoints (`src/interaction/HttpServer.ts`)

| Method & Path | Purpose | Notes |
| :--- | :--- | :--- |
| `GET /` · `GET /landing` | Steampunk Vitoriano console / charter landing page | Zero external `https://` in `src/web/` |
| `GET /manifest.webmanifest` · `GET /sw.js` | Offline-first PWA manifest & service worker | Static assets under `src/web/` |
| `GET /api/snapshot` | Full dashboard state, Kernel health/metrics, events | JSON (`Cache-Control: no-store`) |
| `GET /api/events` | Real-time Kernel & Domain Event stream | Server-Sent Events (`text/event-stream`) |
| `POST /api/intent` | Dispatch command (`{ type, payload, priority? }`) | Special-cases `SubmitObservation` → `AssessAgency` |
| `POST /api/query` | Execute read-only Kernel query (`{ type, payload? }`) | Returns `{ success, output, error? }` |
| `POST /api/kernel/policy` | Update `AttentionPolicy` (`{ deferBackground }`) | Controls background command deferral |
| `POST /api/backup` · `POST /api/restore` | Export/restore SQLite snapshot or `AES-256-GCM` envelope | Requires SQLite mode (`StorageService`) |
| `POST /api/ai/synthesize` | Run configured `AiProvider.complete(...)` | Advisory output only (`advisory: true`) |
| `GET /api/widget` *(RFC-010 §8 integration)* | Compact mobile/PWA summary (Agency score, focus, top mission) | Cached network-first by `sw.js` |
| Sync / Auth / Plugin routes *(RFC-010 §8 integration)* | Token auth, HLC delta sync exchange, plugin install/list | Enforced by `PermissionGuard` when `token-required` |

---

## 5. CLI & Operations Tooling (`RFC-010 §8`, `tools/`)

* **Platform CLI (`src/cli/aurelian.ts`, `RFC-010 §8`):**
  `init`, `start`, `status`, `dispatch <type> [json]`, `query <type> [json]`, `backup`, `restore`, `sync`, `plugin <list|install|unload>`, `doctor`, `eval`.
* **Operations Scripts (`tools/`):**
  * `node tools/install-desktop.mjs [--dry-run] [--out <dir>] [--port <n>]` — generates `.cmd`, `.sh`, `.desktop`, `.reg`, and XDG MIME XML.
  * `node tools/release.mjs [--dry-run] [--out <file>] [--channel <name>] [--secret <key>]` — builds and verifies HMAC-SHA256 checksummed release manifest over `dist/`, `src/web/`, and `package.json`.
  * `node tools/fetch-fonts.mjs` — refreshes bundled SIL OFL `.woff2` fonts in `src/web/fonts/`.
