# ARCH-001: Data Architecture

**Status:** Approved
**Version:** 1.0
**Architecture ID:** ARCH-001
**Governed by:** MSS v1.0 (§14, §16), ADR-002 (Local First), ADR-004 (Zero-Dependency Node-Native Runtime), ONT-001

---

## 1. Scope

Defines the canonical local persistence, migration, full-text indexing, encryption, backup/recovery, and synchronization-preparation architecture for AURELIAN OS.

---

## 2. Structural Design

```text
Engines & Services
       │
       ▼ (IRepository<T> / QueryPort)
Storage Abstraction Layer (src/storage/)
  ├── InMemoryRepository<T>       (test & ephemeral runtime)
  ├── SqliteRepository<T>         (production local-first store via node:sqlite)
  ├── SqliteDatabaseManager       (PRAGMA WAL, migrations, integrity checks, transactions)
  ├── MigrationRunner             (ordered idempotent SQL migrations in _migrations)
  ├── EncryptedBackupService      (node:crypto AES-256-GCM authenticated export/import)
  └── SyncChangelogRecorder       (append-only mutation journal in _sync_changelog)
       │
       ▼
Local SQLite File (.db / :memory:) via node:sqlite
```

---

## 3. Component Boundaries

* **Strict Containment (`ADR-004 §10`):** Only `src/storage/**` may import `node:sqlite`. No Kernel module, Engine, or UI component imports SQLite directly.
* **Kernel Isolation:** The Cognitive Kernel owns no business persistence (`RFC-001 §4`). Storage may be registered as a Platform Service (`RFC-003`) or injected into Engines via `IRepository<T>`.
* **Hybrid Relational + JSON Envelope Model:** Every `ONT-001` entity table stores indexed structural columns (`id`, `entity_type`, `status`, `mission_id`, `updated_at`, `version`, `deleted_at`) alongside a validated `payload_json` column. This supports fast SQL indexing, foreign-key integrity, and lossless schema evolution without destructive table rewrites.
* **Full-Text Retrieval:** Knowledge items and reflections are indexed into an SQLite `FTS5` virtual table (`knowledge_fts`) using SQLite triggers or repository transaction hooks, delivering `<100ms` local search (`MSS §16`) with zero external vector or search dependencies.

---

## 4. Data Flow & Communication

1. **Writes:** An Engine persists an entity through `IRepository<T>.save(entity)`.
2. **Transactions & Changelog:** `SqliteRepository` executes the upsert inside a SQLite transaction, atomically increments/verifies version metadata, and appends an entry to `_sync_changelog (seq, entity_type, entity_id, operation, version, timestamp, payload_hash)`.
3. **Reads:** `getById`, `getAll`, and indexed search queries read defensive copies from SQLite without mutating state.
4. **Backups & Secrets (`ADR-002`, `MSS §16`):** Database snapshots can be exported via SQLite backup/dump into JSON/binary bundles optionally encrypted with `AES-256-GCM` (`scryptSync` key derivation with per-backup random 16-byte salt and 12-byte IV, plus auth tag verification before restore).

---

## 5. Security & Invariants

* **INV-001 (User Data Ownership):** All primary data resides in user-controlled local SQLite files; cloud sync never replaces local ownership.
* **WAL & Foreign Keys Mandatory:** Every database connection initializes `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;`.
* **Corruption Detection & Recovery (`MSS §16`):** Startup runs `PRAGMA integrity_check` (or quick check) and wraps migrations in atomic transactions so interrupted migrations roll back cleanly.
* **Authenticated Encryption Integrity:** Restoring an encrypted backup with an incorrect passphrase or tampered ciphertext/auth-tag fails deterministically before modifying the target database.
