# AURELIAN OS — User Guide

Practical guide to running, operating, securing, and extending your local Cognitive Operating System (`ADR-002`, `ADR-004`, `RFC-010`).

---

## 1. Starting Locally

**Requirements:** Node.js `>= 24.0.0` (verified on `24.12.0`). AURELIAN OS has **zero runtime npm dependencies**.

```bash
npm install        # installs only TypeScript & @types/node for typechecking/build
npm start          # boots local runtime + SQLite (.aurelian/aurelian.db) at http://127.0.0.1:4100
```

### Environment Configuration

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `4100` | Local HTTP/SSE server port (`127.0.0.1` loopback by default) |
| `AURELIAN_DB` | `.aurelian/aurelian.db` | Local SQLite database file path (or `:memory:` for ephemeral runs) |
| `AURELIAN_RELEASE_SECRET` | local dev key | HMAC-SHA256 signing key used by `tools/release.mjs` |

### Desktop Launcher & `.aurelian` File Associations

Generate local OS launchers (`.cmd`, `.sh`, `.desktop`) and `.aurelian` vault association manifests under `.aurelian/desktop/`:

```bash
node tools/install-desktop.mjs            # writes launchers + .reg / XDG MIME XML
node tools/install-desktop.mjs --dry-run  # preview without writing files
```

* **Windows:** Double-click or run `.aurelian\desktop\aurelian-os.cmd`, and optionally import `.aurelian\desktop\aurelian-file-associations.reg` (writes strictly to `HKEY_CURRENT_USER`, no administrator privileges required).
* **Linux/macOS:** Run `.aurelian/desktop/aurelian-os.sh` or register `.aurelian/desktop/aurelian-vault-mime.xml` with `xdg-mime install`.

---

## 2. The Cognitive Loop

AURELIAN OS structures daily thinking and execution across six primary console surfaces (`HOME`, `COGNITION`, `EXECUTION`, `KNOWLEDGE`, `DECISIONS`, `REFLECT`, `SYSTEM`, plus `SEARCH`, `SETTINGS`, and `Ctrl/Cmd+K` Command Palette):

1. **Observe & Assess (`AgencyEngine`):** Submit a cognitive observation (`dimension`, `signal`, `intensity`, `summary`) to update the five-axis **Agency State** (`clarity`, `execution`, `attention`, `learning`, `autonomy`) and derived **Agency Score** (`RFC-007`).
2. **Review Interventions (`ADR-003`):** When strain drops a dimension below `0.45`, the engine surfaces an **advisory** Intervention with traceable `evidenceIds` and explicit alternatives. Choose **Accept**, **Reject** (never penalized), or **Mark Completed** (`+outcomeImpact`).
3. **Protect Attention (`AttentionEngine` & `ContextEngine`):** Start a Focus Session on `HOME` or switch Operating Mode in `SETTINGS` (`Deep Work` or `Focus Mode`). When focus protection is active, `AttentionCommandQueue` defers `background`-priority commands while running `critical` and `focused` commands immediately.
4. **Execute Missions (`MissionEngine`):** Organize work as `Mission → Project → Task`. Completing tasks emits `TaskStatusUpdated`, which `CoreCognitiveChronicle` translates into positive `execution` evidence without gamified streaks.
5. **Commit Decisions (`DecisionEngine`):** Stage choices with at least two explicit alternatives and reversibility classification (`reversible`, `hard_to_reverse`, `irreversible`), record rationale on commitment, and review outcomes later.
6. **Compound Knowledge (`ReflectionEngine` → `KnowledgeEngine`):** Capture structured reflections (`expected` vs `actual` outcome) and promote lessons into the local `FTS5` Knowledge Graph (`supports`, `refines`, `applies_to`, `derived_from`, `contradicts`).

---

## 3. Safe Mode, Crash Telemetry & Encrypted Backups

### Safe Mode Recovery (`RM-001`, `RFC-010 §1`)

If a service or engine fails validation or startup during `boot()`, the Kernel degrades to `SafeMode` instead of crashing silently or corrupting state. In `SafeMode`:
* Arbitrary mutating commands reject with `KernelNotReadyError`.
* Only diagnostic and recovery operations run: `SafeModeDiagnostics`, `KernelHealthQuery`, `VerifyIntegrity`, `BackupSnapshot`, and `RecoveryShutdown`.

### Crash Telemetry (`src/platform/CrashReporter.ts`)

Host crash dumps write rotating JSONL records to `.aurelian/crashes/crash-log.jsonl` (max `64 KiB` × `5` files by default). Before writing, `CrashReporter` automatically redacts OS home directory paths (`<HOME>`), PEM private keys, Bearer tokens, and secret/passphrase/token fields.

### Encrypted Backups (`BackupService`, `AES-256-GCM`)

In **Settings**, provide a passphrase (`>= 4` chars for vault UI export) and click **Export Backup JSON** to generate an authenticated `aurelian-aes-256-gcm-v1` envelope (`scryptSync` + 16-byte salt + 12-byte IV + auth tag). Tampered ciphertexts or wrong passphrases fail verification cleanly before touching the live SQLite database.

---

## 4. Multi-Device Synchronization (`src/sync/`)

AURELIAN OS uses local-first delta sync (`RFC-010 §7`) backed by SQLite Migration v2 tables (`_sync_changelog`, `sync_outbox`, `sync_conflicts`):
* Offline mutations queue deterministically in `sync_outbox` stamped with `device_id` and Hybrid Logical Clock (`hlc`) tokens.
* Concurrent modifications to the same entity either converge deterministically via HLC ordering or surface into `sync_conflicts` for explicit resolution (`ResolveSyncConflict`) without silent data loss.

---

## 5. AI Council & Advisory Safety (`src/ai/`)

* **Offline Default:** `LocalHeuristicAiProvider` synthesizes deterministic guidance and local embeddings with zero network calls.
* **Optional External Providers:** `HttpAiProvider` connects over native `fetch` to local **Ollama** (`/api/chat`) or **OpenAI-compatible** (`/v1/chat/completions`) endpoints, falling back automatically to `LocalHeuristicAiProvider` if offline.
* **Redaction & Provenance:** `PromptAssembler` and `scrubSensitiveText` strip secrets before external calls and tag context items as `[Observed]`, `[Inferred]`, `[Hypothesis]`, or `[Recommendation]`.
* **AI Council (`AiCouncil`):** Generates multi-perspective critiques (**Strategist**, **Skeptic**, **Guardian**). Any proposed state mutation returns `confirmationRequired: true` and awaits explicit human approval.

---

## 6. Mobile & Offline PWA (`src/web/`)

AURELIAN OS ships as a zero-external-URL installable Progressive Web App (`manifest.webmanifest` + `sw.js`):
* **Install:** Open the console in Chrome, Edge, or Safari/iOS over `localhost` (or local HTTPS tunnel) and select **Install App / Add to Home Screen** (`standalone` display, Steampunk Vitoriano `#F5DEB3` / `#5C0000` theme).
* **Offline Behavior:** `sw.js` caches static shell assets (`/` HTML, `/app.js`, `/css/*`, `/fonts/*`) cache-first, streams live SSE `/api/events` directly when online, and falls back to the last cached `/api/snapshot` or `/api/widget` JSON when offline.
