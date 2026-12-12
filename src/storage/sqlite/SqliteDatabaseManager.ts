// src/storage/sqlite/SqliteDatabaseManager.ts
// Owns the node:sqlite connection, pragmas, atomic migrations, integrity checks,
// nested-safe transactions, collections, and sync changelog recording (ARCH-001, SDD-005).
// Only src/storage/** may import node:sqlite (ADR-004 §10).

import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import { CORE_MIGRATIONS } from './migrations.ts';
import type { SqliteMigration } from './migrations.ts';
import { SqliteRepository } from './SqliteRepository.ts';

export interface ChangelogExtras {
    deviceId?: string;
    hlc?: string;
    deltaPayload?: string;
    deletedAt?: number;
}

export interface SyncChangelogEntry extends ChangelogExtras {
    seq: number;
    tableName: string;
    entityId: string;
    op: 'upsert' | 'delete';
    version: number;
    payloadHash: string;
    timestamp: number;
}

export interface AppliedMigration {
    id: number;
    name: string;
    appliedAt: number;
}

export class SqliteDatabaseManager {
    readonly #db: DatabaseSync;
    readonly #path: string;
    #savepointCounter = 0;

    constructor(dbPath = ':memory:') {
        this.#path = dbPath;
        if (dbPath !== ':memory:') {
            mkdirSync(dirname(dbPath), { recursive: true });
        }
        this.#db = new DatabaseSync(dbPath, {
            enableForeignKeyConstraints: true,
            timeout: 5000
        });
        if (dbPath !== ':memory:') this.#db.exec('PRAGMA journal_mode = WAL;');
        this.#db.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;');
    }

    get db(): DatabaseSync {
        return this.#db;
    }

    get path(): string {
        return this.#path;
    }

    get isOpen(): boolean {
        return this.#db.isOpen;
    }

    collection<T extends { id: string }>(name: string): SqliteRepository<T> {
        return new SqliteRepository<T>(this, 'domain_records', { collection: name });
    }

    migrate(migrations: readonly SqliteMigration[] = CORE_MIGRATIONS): AppliedMigration[] {
        this.#db.exec(`
            CREATE TABLE IF NOT EXISTS _migrations (
                id INTEGER PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                applied_at INTEGER NOT NULL
            );
        `);

        const rows = this.#db
            .prepare('SELECT id, name, applied_at FROM _migrations ORDER BY id ASC')
            .all() as Array<{ id: number; name: string; applied_at: number }>;

        const appliedIds = new Set(rows.map(r => r.id));
        const ordered = [...migrations].sort((a, b) => a.id - b.id);
        const newlyApplied: AppliedMigration[] = [];

        for (const migration of ordered) {
            if (appliedIds.has(migration.id)) continue;
            const appliedAt = Date.now();
            this.transaction(() => {
                this.#db.exec(migration.sql);
                this.#db
                    .prepare('INSERT INTO _migrations (id, name, applied_at) VALUES (?, ?, ?)')
                    .run(migration.id, migration.name, appliedAt);
            });
            newlyApplied.push({ id: migration.id, name: migration.name, appliedAt });
        }

        return newlyApplied;
    }

    getAppliedMigrations(): AppliedMigration[] {
        const rows = this.#db
            .prepare('SELECT id, name, applied_at FROM _migrations ORDER BY id ASC')
            .all() as Array<{ id: number; name: string; applied_at: number }>;
        return rows.map(r => ({ id: r.id, name: r.name, appliedAt: r.applied_at }));
    }

    transaction<R>(fn: () => R): R {
        if (this.#db.isTransaction) {
            this.#savepointCounter += 1;
            const sp = `sp_${this.#savepointCounter}`;
            this.#db.exec(`SAVEPOINT ${sp};`);
            try {
                const res = fn();
                this.#db.exec(`RELEASE SAVEPOINT ${sp};`);
                return res;
            } catch (err) {
                this.#db.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp};`);
                throw err;
            }
        }

        this.#db.exec('BEGIN IMMEDIATE;');
        try {
            const res = fn();
            this.#db.exec('COMMIT;');
            return res;
        } catch (err) {
            if (this.#db.isTransaction) this.#db.exec('ROLLBACK;');
            throw err;
        }
    }

    recordChangelog(
        tableName: string,
        entityId: string,
        op: 'upsert' | 'delete',
        version: number,
        payloadJson: string,
        timestamp = Date.now(),
        extras?: ChangelogExtras
    ): void {
        const hash = createHash('sha256').update(payloadJson).digest('hex');
        this.#db
            .prepare(
                `INSERT INTO _sync_changelog
                 (table_name, entity_id, op, version, payload_hash, timestamp, device_id, hlc, delta_payload, deleted_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
                tableName,
                entityId,
                op,
                version,
                hash,
                timestamp,
                extras?.deviceId ?? null,
                extras?.hlc ?? null,
                extras?.deltaPayload ?? null,
                extras?.deletedAt ?? null
            );
    }

    getChangelog(sinceSeq = 0): SyncChangelogEntry[] {
        const rows = this.#db
            .prepare(
                `SELECT seq, table_name, entity_id, op, version, payload_hash, timestamp,
                        device_id, hlc, delta_payload, deleted_at
                 FROM _sync_changelog
                 WHERE seq > ?
                 ORDER BY seq ASC`
            )
            .all(sinceSeq) as Array<{
            seq: number;
            table_name: string;
            entity_id: string;
            op: 'upsert' | 'delete';
            version: number;
            payload_hash: string;
            timestamp: number;
            device_id: string | null;
            hlc: string | null;
            delta_payload: string | null;
            deleted_at: number | null;
        }>;

        return rows.map(r => {
            const entry: SyncChangelogEntry = {
                seq: r.seq,
                tableName: r.table_name,
                entityId: r.entity_id,
                op: r.op,
                version: r.version,
                payloadHash: r.payload_hash,
                timestamp: r.timestamp
            };
            if (r.device_id !== null) entry.deviceId = r.device_id;
            if (r.hlc !== null) entry.hlc = r.hlc;
            if (r.delta_payload !== null) entry.deltaPayload = r.delta_payload;
            if (r.deleted_at !== null) entry.deletedAt = r.deleted_at;
            return entry;
        });
    }

    checkIntegrity(): boolean {
        const row = this.#db.prepare('PRAGMA quick_check').get() as { quick_check?: string } | undefined;
        return row?.quick_check === 'ok';
    }

    close(): void {
        if (this.#db.isOpen) this.#db.close();
    }
}
