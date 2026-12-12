// src/storage/sqlite/SqliteRepository.ts
// Parameterized SQLite implementation of IRepository<T> supporting both legacy v1
// entity tables and v2 collection-scoped domain_records (ARCH-001, SDD-005).

import { cloneValidEntity } from '../IRepository.ts';
import type { IRepository } from '../IRepository.ts';
import type { EntityTableName } from './migrations.ts';
import { ENTITY_TABLES } from './migrations.ts';
import type { SqliteDatabaseManager } from './SqliteDatabaseManager.ts';

export interface SqliteRepositoryOptions {
    collection?: string;
    schemaVersion?: number;
}

export class SqliteRepository<T extends { id: string }> implements IRepository<T> {
    readonly #getManager: () => SqliteDatabaseManager;
    readonly #table: EntityTableName | 'domain_records';
    readonly #collection?: string;
    readonly #schemaVersion: number;

    constructor(
        manager: SqliteDatabaseManager | (() => SqliteDatabaseManager),
        table: EntityTableName | 'domain_records',
        options: SqliteRepositoryOptions = {}
    ) {
        if (table === 'domain_records') {
            if (typeof options.collection !== 'string' || options.collection.trim().length === 0) {
                throw new Error('SqliteRepository for domain_records requires a non-empty collection name.');
            }
            this.#collection = options.collection.trim();
        } else if (!ENTITY_TABLES.includes(table)) {
            throw new Error(`Unsupported entity table "${String(table)}".`);
        }

        this.#getManager = typeof manager === 'function' ? manager : () => manager;
        this.#table = table;
        this.#schemaVersion = options.schemaVersion ?? 1;
    }

    get #manager(): SqliteDatabaseManager {
        return this.#getManager();
    }

    get tableName(): EntityTableName | 'domain_records' {
        return this.#table;
    }

    get collectionName(): string | undefined {
        return this.#collection;
    }

    async getById(id: string): Promise<T | null> {
        const row = this.#collection !== undefined
            ? (this.#manager.db
                .prepare('SELECT payload AS json FROM domain_records WHERE collection = ? AND id = ? AND deleted_at IS NULL')
                .get(this.#collection, id) as { json: string } | undefined)
            : (this.#manager.db
                .prepare(`SELECT payload_json AS json FROM ${this.#table} WHERE id = ?`)
                .get(id) as { json: string } | undefined);

        return row === undefined ? null : structuredClone(JSON.parse(row.json) as T);
    }

    async getAll(): Promise<T[]> {
        const rows = this.#collection !== undefined
            ? (this.#manager.db
                .prepare('SELECT payload AS json FROM domain_records WHERE collection = ? AND deleted_at IS NULL ORDER BY rowid ASC')
                .all(this.#collection) as Array<{ json: string }>)
            : (this.#manager.db
                .prepare(`SELECT payload_json AS json FROM ${this.#table} ORDER BY rowid ASC`)
                .all() as Array<{ json: string }>);

        return rows.map(row => structuredClone(JSON.parse(row.json) as T));
    }

    async save(entity: T): Promise<void> {
        const cloned = cloneValidEntity(entity);
        const now = Date.now();
        const payloadJson = JSON.stringify(cloned);
        const explicitVersion = (cloned as { version?: unknown }).version;

        this.#manager.transaction(() => {
            if (this.#collection !== undefined) {
                const existing = this.#manager.db
                    .prepare('SELECT version, created_at FROM domain_records WHERE collection = ? AND id = ?')
                    .get(this.#collection, cloned.id) as { version: number; created_at: number } | undefined;

                const nextVersion = this.#resolveVersion(explicitVersion, existing?.version);
                const createdAt = existing?.created_at ?? now;
                this.#manager.db
                    .prepare(
                        `INSERT INTO domain_records
                         (collection, id, version, schema_version, deleted_at, created_at, updated_at, payload)
                         VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
                         ON CONFLICT(collection, id) DO UPDATE SET
                           version = excluded.version,
                           schema_version = excluded.schema_version,
                           deleted_at = NULL,
                           updated_at = excluded.updated_at,
                           payload = excluded.payload`
                    )
                    .run(this.#collection, cloned.id, nextVersion, this.#schemaVersion, createdAt, now, payloadJson);

                this.#manager.recordChangelog(this.#collection, cloned.id, 'upsert', nextVersion, payloadJson, now, {
                    deltaPayload: payloadJson
                });
                return;
            }

            const existing = this.#manager.db
                .prepare(`SELECT version FROM ${this.#table} WHERE id = ?`)
                .get(cloned.id) as { version: number } | undefined;
            const nextVersion = this.#resolveVersion(explicitVersion, existing?.version);

            this.#manager.db
                .prepare(
                    `INSERT INTO ${this.#table} (id, payload_json, updated_at, version)
                     VALUES (?, ?, ?, ?)
                     ON CONFLICT(id) DO UPDATE SET
                       payload_json = excluded.payload_json,
                       updated_at = excluded.updated_at,
                       version = excluded.version`
                )
                .run(cloned.id, payloadJson, now, nextVersion);

            this.#manager.recordChangelog(this.#table, cloned.id, 'upsert', nextVersion, payloadJson, now);
        });
    }

    async delete(id: string): Promise<boolean> {
        const now = Date.now();
        return this.#manager.transaction(() => {
            if (this.#collection !== undefined) {
                const existing = this.#manager.db
                    .prepare('SELECT version, deleted_at FROM domain_records WHERE collection = ? AND id = ?')
                    .get(this.#collection, id) as { version: number; deleted_at: number | null } | undefined;

                if (!existing || existing.deleted_at !== null) return false;
                const nextVersion = existing.version + 1;
                const res = this.#manager.db
                    .prepare('UPDATE domain_records SET deleted_at = ?, updated_at = ?, version = ? WHERE collection = ? AND id = ?')
                    .run(now, now, nextVersion, this.#collection, id);
                const deleted = Number(res.changes) > 0;
                if (deleted) {
                    this.#manager.recordChangelog(this.#collection, id, 'delete', nextVersion, '{}', now, { deletedAt: now });
                }
                return deleted;
            }

            const existing = this.#manager.db
                .prepare(`SELECT version FROM ${this.#table} WHERE id = ?`)
                .get(id) as { version: number } | undefined;
            if (existing === undefined) return false;

            const result = this.#manager.db.prepare(`DELETE FROM ${this.#table} WHERE id = ?`).run(id);
            const deleted = Number(result.changes) > 0;
            if (deleted) {
                this.#manager.recordChangelog(this.#table, id, 'delete', existing.version + 1, '{}', now);
            }
            return deleted;
        });
    }

    #resolveVersion(explicit: unknown, current?: number): number {
        return typeof explicit === 'number' && Number.isInteger(explicit) && explicit > 0
            ? explicit
            : (current ?? 0) + 1;
    }
}
