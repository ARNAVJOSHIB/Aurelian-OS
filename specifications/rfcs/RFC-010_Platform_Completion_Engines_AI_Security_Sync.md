# RFC-010: Platform Completion — Remaining Engines, AI Runtime, Chronicles, Plugins, Security & Sync

- **Status:** Approved
- **Phase:** Phases 2, 3, 7, 9, 10, 11, 12, 13–16 Completion
- **Date:** 2026-11-30

## 1. Phase 2 Carried-Forward Kernel Additions
- **Safe Mode Command/Query Subset:** In `SafeMode`, `AurelianKernel` permits only commands/queries registered in `SAFE_MODE_ALLOWED_COMMANDS` / `SAFE_MODE_ALLOWED_QUERIES` (`SafeModeDiagnostics`, `KernelHealthQuery`, `VerifyIntegrity`, `BackupSnapshot`, `RecoveryShutdown`). All other types reject with `KernelNotReadyError` and increment `rejectedDispatches`.
- **Runtime Engine Lifecycle Commands:** Kernel intercepts `RegisterEngine` (validates contract, registers, runs `initialize`/`start` if already booted, updates `HealthMonitor`, emits `EngineRegistered`) and `UnregisterEngine` (stops/disposes, untrack health, unregisters, emits `EngineUnregistered`).
- **Service Boot Ordering & Bus Parity:** Services initialize and start in topological dependency order (`ValidationError` / cycle error on circular dependencies). `LocalCommandBus` and `LocalQueryBus` share unified dispatch containment.

## 2. Phase 3 Remaining 8 Core Engines
All 8 extend the rebuilt declarative `BaseEngine`, store state via `IRepository<T>` backed by `InMemoryRepository` or SQLite `domain_records`, and expose deterministic commands/queries/events:
1. **`engine:learning` (`LearningEngine`)**: Tracks skill modules, deliberate practice sessions, spaced-recall reviews, and mastery score (`AddLearningTopic`, `RecordPracticeSession`, `ReviewRecallItem` -> `LearningProgressQuery`).
2. **`engine:evolution` (`EvolutionEngine`)**: Manages self-experiments/hypotheses, habit cadence, and adaptation verdicts (`CreateExperiment`, `LogExperimentResult`, `RecordHabitTick` -> `EvolutionSummaryQuery`).
3. **`engine:health` (`HealthEngine`)**: Records sleep, energy, movement, and biometrics; computes recovery capacity and burnout risk (`LogHealthMetric`, `LogRecoveryCheck` -> `HealthStatusQuery`).
4. **`engine:finance` (`FinanceEngine`)**: Local double-entry/ledger snapshots, monthly burn vs liquid reserve, runway months, and financial sovereignty index (`RecordFinanceEntry`, `SetReserveSnapshot` -> `FinanceOverviewQuery`).
5. **`engine:relationship` (`RelationshipEngine`)**: Trusted contacts, interaction cadence, promises/reciprocity balance (`UpsertContact`, `LogRelationshipTouch` -> `RelationshipNetworkQuery`).
6. **`engine:identity` (`IdentityEngine`)**: Declared core values, non-negotiable principles, identity statements, and alignment checks (`DefineCoreValue`, `CheckValueAlignment` -> `IdentityCharterQuery`).
7. **`engine:rules` (`RulesEngine`)**: User-defined conditional operating heuristics and deterministic rule evaluation (`UpsertOperatingRule`, `EvaluateOperatingRules` -> `ListOperatingRulesQuery`).
8. **`engine:simulation` (`SimulationEngine`)**: Counterfactual horizon projections (agency trajectory, runway stress test, capacity allocation sensitivity) (`RunCounterfactualSimulation` -> `ListSimulationsQuery`).

## 3. Phase 7 Complete AI Layer (`src/ai/`, `src/services/`)
- **Providers:** Keep deterministic `LocalHeuristicAiProvider` (`complete`, `embed`). Add `HttpAiProvider` supporting local **Ollama** (`/api/chat`, `/api/embeddings`) and **OpenAI-compatible** (`/v1/chat/completions`, `/v1/embeddings`) over native `fetch` with configurable timeout and automatic offline fallback to `LocalHeuristicAiProvider`.
- **Memory Service (`service:memory`)**: Episodic memory store (`remember`, `recall`, `summarizeWindow`) feeding prompt assembly.
- **Prompt Assembly & Safety (`PromptAssembler`, `scrubSensitiveText`)**: Redacts API tokens, PEM keys, passwords, and high-entropy secrets before any remote provider call; builds bounded context packets tagging sources explicitly as `[Observed]`, `[Inferred]`, `[Hypothesis]`, or `[Recommendation]` (`ADR-003 §5`).
- **Tool Calling Runtime (`AiToolRegistry`)**: Exposes read-only Kernel query tools directly to AI planners; mutating tool proposals return `confirmationRequired: true` staged intents requiring explicit human approval.
- **AI Council & Evaluation (`AiCouncil`, `evaluateAiResponse`)**: Synthesizes multi-perspective critiques (Strategist, Skeptic, Guardian) and verifies schema/provenance/redaction/latency against benchmark fixtures.

## 4. Phase 9 Chronicle Workflows (`src/chronicles/`)
Zero cross-engine direct imports; all coordination subscribes to `kernel.eventBus` and invokes `kernel.commandBus` / `kernel.queryBus`:
- `CoreCognitiveChronicle`: Decision, Attention, Mission, Reflection -> Agency recalculation, Knowledge promotion, and Attention scheduling policy updates.
- `FinanceChronicle`: Burn/runway drops below threshold -> publishes Agency constraint observation & Rules check.
- `HealthChronicle`: Low recovery / high burnout risk -> recommends Attention capacity tightening and Agency observation.
- `KnowledgeChronicle`: Promotes high-signal reflections/learning mastery into Knowledge items & backlinks.
- `ResearchChronicle`: Pairs Knowledge search + Simulation projection + AI Council dossier synthesis.
- `AiChronicle`: Periodic or on-demand context assembly + AI Council advisory generation with stored evaluation score.

## 5. Phase 10 Plugin Platform (`src/plugins/`)
- **Manifest & SDK:** `PluginManifest { id, name, version, description, entry, sha256, permissions[], commands[], queries[] }`, plus `definePlugin(...)`.
- **Permissions & Verification:** Capabilities (`query:read`, `command:dispatch`, `event:subscribe`, `storage:collection`, `ai:complete`); SHA-256 content check before loading; Kernel wrapper rejects undeclared command/query emissions or ungranted capabilities.
- **Loader & Registry:** `PluginManager` loads/unloads local or marketplace-registered plugins through Kernel `RegisterEngine`/`UnregisterEngine` commands and exposes discovery listing (`InstallPlugin`, `UnloadPlugin`, `ListPluginsQuery`).

## 6. Phase 11 Security (`src/security/`)
- **Identity & Auth (`AuthManager`)**: Local passphrase enrollment (`scryptSync` + 32-byte salt, minimum 8 chars), HMAC-SHA256 bearer session tokens verified via `timingSafeEqual`, configurable `authMode: 'open-local' | 'token-required'`.
- **Secrets (`SecretVault`)**: Encrypted key/secret storage reusing `CryptoVault` AES-256-GCM.
- **Tamper-Evident Audit Log (`AuditLog`)**: Append-only SHA-256 hash-chained log (`prevHash`, `entryHash`) persisted in SQLite `audit_log` or memory, verifying chain integrity (`verifyChain()`).
- **Permissions (`PermissionGuard`)**: Enforces actor scopes (`read`, `write`, `admin`, `sync`, `plugin`) when auth is active.

## 7. Phase 12 Synchronization (`src/sync/`)
- **Schema Extension (Migration v2):** Extends `_sync_changelog` with `device_id`, `hlc`, `delta_payload`, and `deleted_at`; adds `sync_outbox` and `sync_conflicts` tables.
- **Sync Protocol (`SyncService`)**: Produces deterministic HLC-stamped delta batches, resolves concurrent same-entity modifications via vector/HLC ordering (detecting divergent concurrent edits into `sync_conflicts` unless LWW auto-policy chosen), supports manual resolution (`ResolveSyncConflict`), and queues offline mutations cleanly.

## 8. Phase 13–16 Desktop Host, Mobile PWA, SDK/CLI & Operations
- **Host Integration (`src/platform/desktop.ts`)**: Generates `.aurelian` file association manifests, local startup launcher scripts, signed release checksum verification, and attaches `CrashReporter` to `kernel.failures`.
- **Mobile & Offline PWA (`src/web/manifest.webmanifest`, `src/web/sw.js`, `/api/widget`)**: Zero-external-URL installable manifest, offline asset cache worker, and compact agency/mission/focus widget feed.
- **SDK & CLI (`src/sdk/index.ts`, `src/cli/aurelian.ts`)**: Exposes stable barrel exports and subcommands (`init`, `start`, `status`, `dispatch`, `query`, `backup`, `restore`, `sync`, `plugin`, `doctor`, `eval`).
- **CI/CD & Release (`.github/workflows/ci.yml`, `tools/release.mjs`)**: Automated `verify`, `stress`, `build`, and SHA-256 release bundle checks.
