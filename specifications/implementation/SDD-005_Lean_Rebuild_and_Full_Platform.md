# SDD-005: Lean Core Rebuild & Full Platform Realization

- **Spec Baseline:** `ADR-008`, `RFC-010`, `RM-001`, `ARCH-000`
- **Target Scope:** Phases 2–20 complete modular layout, SQLite Migration v2, parallel build ownership, and verification gates.

## 1. Declarative Engine & Kernel Unification
- **`src/kernel/`**:
  - `LocalCommandBus` & `LocalQueryBus` share `dispatchToEngine(...)` logic without breaking existing constructor/return shapes.
  - `envelope.ts` shares `VALID_PRIORITIES` and `validateEnvelope(...)` across commands/queries; `AurelianKernel` delegates priority checks consistently and validates service dependencies before starting services in topological order.
  - `AurelianKernel` handles `SafeMode` diagnostic/recovery subset + `RegisterEngine` / `UnregisterEngine` commands cleanly while retaining exact `Running` / `Pause` drain microtask semantics.
  - `HealthMonitor.untrack` triggers automatically when engines or services unregister.
- **`src/engines/BaseEngine.ts`**:
  - Provides `commandHandlers` and `queryHandlers` maps, `registerCommand(type, fn)` / `registerQuery(type, fn)` helpers, plus `ok(events, output?)`, `fail(message)`, `makeEvent(type, payload, correlationId)`, `reqStr(obj, key)`, `clamp01(n)`, and `trimTags(arr)` helpers.
  - `src/engines/shared.ts` (or methods directly on `BaseEngine`) holds repository defaulting/ports so none of the 15 engines need duplicated constructor switches or 25-line routing boilerplate.

## 2. SQLite Migration v2 (`src/storage/sqlite/migrations.ts`)
Retains all 14 Migration v1 tables intact, and adds Migration v2:
- `domain_records (collection TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, schema_version INTEGER NOT NULL DEFAULT 1, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (collection, id))`
- `_sync_changelog` extended cleanly (`ALTER TABLE _sync_changelog ADD COLUMN device_id TEXT; ADD COLUMN hlc TEXT; ADD COLUMN delta_payload TEXT; ADD COLUMN deleted_at INTEGER;`)
- `audit_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, timestamp INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, resource TEXT NOT NULL, outcome TEXT NOT NULL, prev_hash TEXT NOT NULL, entry_hash TEXT NOT NULL, details TEXT)`
- `sync_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, collection TEXT NOT NULL, entity_id TEXT NOT NULL, op TEXT NOT NULL, hlc TEXT NOT NULL, payload TEXT, synced INTEGER NOT NULL DEFAULT 0)`
- `sync_conflicts (id TEXT PRIMARY KEY, collection TEXT NOT NULL, entity_id TEXT NOT NULL, local_hlc TEXT NOT NULL, remote_hlc TEXT NOT NULL, local_payload TEXT NOT NULL, remote_payload TEXT NOT NULL, status TEXT NOT NULL, resolved_at INTEGER)`
- `SqliteRepository` transparently serves both legacy v1 tables (`table !== 'domain_records'`) AND collection-scoped `domain_records` via `new SqliteRepository(db, 'domain_records', { collection: 'finance_entries' })` or `db.collection(name)`.
- `BackupService` exports/restores BOTH v1 tables AND Migration v2 tables (`domain_records`, `audit_log`, etc.) and updates `knowledge_fts` + `_sync_changelog` consistently.

## 3. Parallel Build Tracks (Zero File-Write Overlap)
1. **Track A — Kernel & Storage & Existing 7 Engines Ponytail Rebuild:**
   - Owns: `src/kernel/**`, `src/storage/**`, `src/engines/BaseEngine.ts`, `src/engines/agency/**`, `src/engines/attention/**`, `src/engines/context/**`, `src/engines/decision/**`, `src/engines/knowledge/**`, `src/engines/mission/**`, `src/engines/reflection/**`, `src/services/StorageService.ts`, `src/testing/MockEngine.ts`.
2. **Track B — Phase 3 Remaining 8 Engines + Phase 7 AI + Phase 9 Chronicles:**
   - Owns (new directories/files, depending only on rebuilt `BaseEngine` / Kernel interfaces / `IRepository`):
     - `src/engines/{learning,evolution,health,finance,relationship,identity,rules,simulation}/*`
     - `src/ai/{HttpAiProvider.ts,PromptAssembler.ts,AiToolRegistry.ts,AiCouncil.ts,safety.ts,eval.ts}` + `src/services/{AiService.ts,MemoryService.ts}`
     - `src/chronicles/*`
3. **Track C — Phase 10 Plugins + Phase 11 Security + Phase 12 Sync:**
   - Owns (new directories/files):
     - `src/plugins/*`
     - `src/security/*`
     - `src/sync/*`
4. **Track D — Phase 13/14 Platform & PWA + Phase 15 CLI/SDK + Phase 16 Ops + Phase 18–20 Docs:**
   - Owns:
     - `src/platform/*`
     - `src/cli/*`, `src/sdk/*`
     - `tools/release.mjs`, `tools/install-desktop.mjs`, `.github/workflows/ci.yml`
     - `src/web/manifest.webmanifest`, `src/web/sw.js`
     - `docs/{USER_GUIDE,DEVELOPER_SDK,API_REFERENCE,PLATFORM_BIBLE,ECOSYSTEM}.md`, `standards/STD-001_Architectural_Vocabulary.md`, `standards/STD-002_Document_Writing_Standard.md`, `.architecture/notebook.md`

*Integration Step (Main Agent after Track A–D merge):* Wire new engines, chronicles, security, plugins, sync, AI Council, telemetry, and widget API cleanly into `src/interaction/AurelianRuntime.ts`, `src/interaction/HttpServer.ts`, `src/kernel/diagnostics/CrashReporter.ts`, `src/app/main.ts`, `src/web/{index.html,app.js,css/*}`, `site/index.html` (check static hygiene!), and `package.json`, then run full unit/integration/security/chaos/E2E/stress/build verification.

## 4. Verification Gates
- `npm run typecheck` (strict TS, `erasableSyntaxOnly`, `verbatimModuleSyntax`, 0 errors)
- `npm run test` (all 23 existing suites + unit tests for 8 new engines, AI, Chronicles, Plugins + `security.test.ts` + `sync-chaos.test.ts` multi-process test + `web-e2e.test.ts`)
- `npm run stress` + `npm run build`
