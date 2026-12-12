# SDD-003: Data Layer Implementation Design

**Status:** Approved
**Version:** 1.0
**SDD ID:** SDD-003
**Governed by:** ARCH-001, ONT-001, ADR-002, ADR-004

---

## 1. Subsystem Focus

Implements the Phase 5 Data Layer (`src/storage/`) directly over Node 24's built-in `node:sqlite` (`DatabaseSync`) and `node:crypto` modules with zero runtime dependencies.

---

## 2. Technology Stack

* **Database Engine:** `node:sqlite` (`DatabaseSync`) with SQLite `3.50+` (`WAL`, `FTS5`).
* **Cryptography:** `node:crypto` (`scryptSync`, `randomBytes`, `createCipheriv('aes-256-gcm')`, `createDecipheriv('aes-256-gcm')`, `createHash('sha256')`).
* **Testing:** `node:test` using `:memory:` and isolated temporary directories.

---

## 3. High-Level Implementation

* **`SqliteDatabaseManager` (`src/storage/sqlite/SqliteDatabaseManager.ts`):**
  * Opens `:memory:` or file-backed SQLite database.
  * Applies mandatory pragmas (`journal_mode = WAL` for file DBs, `foreign_keys = ON`, `synchronous = NORMAL`, `busy_timeout = 5000`).
  * Runs integrity check (`PRAGMA quick_check`) and executes ordered `Migration[]` inside explicit `BEGIN ... COMMIT` transactions tracked in `_migrations (id, name, applied_at)`.
* **`SqliteRepository<T>` (`src/storage/sqlite/SqliteRepository.ts`):**
  * Implements `IRepository<T>` uniformly across any `ONT-001` table `(id TEXT PRIMARY KEY, payload_json TEXT NOT NULL, updated_at INTEGER NOT NULL, version INTEGER NOT NULL)` plus optional indexed extractors (`extraColumns`) and atomic `_sync_changelog` appends on `save()` and `delete()`.
  * Returns `structuredClone`d entities; validates non-empty IDs; keeps SQL queries parameterized.
* **`KnowledgeSearchIndex` (`src/storage/sqlite/KnowledgeSearchIndex.ts`):**
  * Manages SQLite `FTS5` virtual table `knowledge_fts (item_id UNINDEXED, title, content, tags)` with BM25 ranking for sub-100ms local knowledge retrieval.
* **`BackupService` & `CryptoVault` (`src/storage/security/BackupService.ts`, `CryptoVault.ts`):**
  * `CryptoVault`: `encryptString(plaintext, passphrase)` / `decryptString(envelope, passphrase)` using `scryptSync` (`N=16384, r=8, p=1`), random 16-byte salt, random 12-byte IV, `aes-256-gcm`, and 16-byte authentication tag.
  * `BackupService`: exports deterministic database snapshot `{ formatVersion, exportedAt, tables, changelogCursor }` as plain JSON or `AES-256-GCM` encrypted envelope, and restores transactionally into a clean/target database.

---

## 4. Schema Layout (Initial Migration `001_initial_schema`)

* `_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)`
* `_sync_changelog (seq INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, entity_id TEXT NOT NULL, op TEXT NOT NULL, version INTEGER NOT NULL, payload_hash TEXT NOT NULL, timestamp INTEGER NOT NULL)`
* Entity tables (`agency_observations`, `agency_assessments`, `agency_constraints`, `agency_interventions`, `decisions`, `attention_sessions`, `attention_budgets`, `context_records`, `missions`, `projects`, `tasks`, `reflections`, `knowledge_items`, `knowledge_links`), each keyed by `id TEXT PRIMARY KEY`, storing `payload_json TEXT NOT NULL`, `updated_at INTEGER NOT NULL`, `version INTEGER NOT NULL`, plus domain foreign-key indexes where helpful.
* `knowledge_fts USING fts5(item_id UNINDEXED, title, content, tags)`.

---

## 5. Error Handling & Integrity

* Any migration SQL error rolls back the entire migration step and leaves `_migrations` unchanged.
* Decryption failure (wrong passphrase or corrupted auth tag/ciphertext) throws a typed `VaultIntegrityError` before touching live tables.
* `SqliteDatabaseManager.close()` cleanly closes the handle so tests and processes exit deterministically.
