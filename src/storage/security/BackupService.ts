// src/storage/security/BackupService.ts
// Plaintext JSON and AES-256-GCM encrypted backup & transactional restore for v1 + v2 tables.

import { ENTITY_TABLES } from '../sqlite/migrations.ts';
import type { EntityTableName } from '../sqlite/migrations.ts';
import { upsertKnowledgeFts } from '../sqlite/KnowledgeSearchIndex.ts';
import type { SqliteDatabaseManager } from '../sqlite/SqliteDatabaseManager.ts';
import { decryptString, encryptString } from './CryptoVault.ts';
import type { EncryptedEnvelope } from './CryptoVault.ts';

export interface BackupRow {
    id: string;
    payloadJson: string;
    updatedAt: number;
    version: number;
}

export interface DomainRecordBackupRow {
    collection: string;
    id: string;
    version: number;
    schemaVersion: number;
    deletedAt: number | null;
    createdAt: number;
    updatedAt: number;
    payload: string;
}

export interface AuditLogBackupRow {
    seq: number;
    timestamp: number;
    actor: string;
    action: string;
    resource: string;
    outcome: string;
    prevHash: string;
    entryHash: string;
    details: string | null;
}

export interface SyncOutboxBackupRow {
    seq: number;
    collection: string;
    entityId: string;
    op: string;
    hlc: string;
    payload: string | null;
    synced: number;
}

export interface SyncConflictBackupRow {
    id: string;
    collection: string;
    entityId: string;
    localHlc: string;
    remoteHlc: string;
    localPayload: string;
    remotePayload: string;
    status: string;
    resolvedAt: number | null;
}

export interface DatabaseBackupSnapshot {
    readonly formatVersion: 1;
    readonly exportedAt: number;
    readonly tables: Record<EntityTableName, BackupRow[]>;
    readonly domainRecords?: DomainRecordBackupRow[];
    readonly auditLog?: AuditLogBackupRow[];
    readonly syncOutbox?: SyncOutboxBackupRow[];
    readonly syncConflicts?: SyncConflictBackupRow[];
    readonly changelogCursor: number;
}

const hasTable = (manager: SqliteDatabaseManager, name: string): boolean =>
    manager.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;

export class BackupService {
    exportSnapshot(manager: SqliteDatabaseManager): DatabaseBackupSnapshot {
        const tables = {} as Record<EntityTableName, BackupRow[]>;
        for (const table of ENTITY_TABLES) {
            const rows = manager.db
                .prepare(`SELECT id, payload_json AS payloadJson, updated_at AS updatedAt, version FROM ${table} ORDER BY rowid ASC`)
                .all() as unknown as BackupRow[];
            tables[table] = rows;
        }

        const seqRow = manager.db
            .prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq FROM _sync_changelog')
            .get() as { max_seq: number } | undefined;

        const readIfExists = <T>(table: string, sql: string): T[] | undefined =>
            hasTable(manager, table) ? (manager.db.prepare(sql).all() as unknown as T[]) : undefined;

        const domainRecords = readIfExists<DomainRecordBackupRow>(
            'domain_records',
            `SELECT collection, id, version, schema_version AS schemaVersion,
                    deleted_at AS deletedAt, created_at AS createdAt, updated_at AS updatedAt, payload
             FROM domain_records ORDER BY rowid ASC`
        );
        const auditLog = readIfExists<AuditLogBackupRow>(
            'audit_log',
            `SELECT seq, timestamp, actor, action, resource, outcome,
                    prev_hash AS prevHash, entry_hash AS entryHash, details
             FROM audit_log ORDER BY seq ASC`
        );
        const syncOutbox = readIfExists<SyncOutboxBackupRow>(
            'sync_outbox',
            `SELECT seq, collection, entity_id AS entityId, op, hlc, payload, synced
             FROM sync_outbox ORDER BY seq ASC`
        );
        const syncConflicts = readIfExists<SyncConflictBackupRow>(
            'sync_conflicts',
            `SELECT id, collection, entity_id AS entityId, local_hlc AS localHlc, remote_hlc AS remoteHlc,
                    local_payload AS localPayload, remote_payload AS remotePayload, status, resolved_at AS resolvedAt
             FROM sync_conflicts ORDER BY rowid ASC`
        );

        return {
            formatVersion: 1,
            exportedAt: Date.now(),
            tables,
            ...(domainRecords ? { domainRecords } : {}),
            ...(auditLog ? { auditLog } : {}),
            ...(syncOutbox ? { syncOutbox } : {}),
            ...(syncConflicts ? { syncConflicts } : {}),
            changelogCursor: seqRow?.max_seq ?? 0
        };
    }

    exportEncrypted(manager: SqliteDatabaseManager, passphrase: string): EncryptedEnvelope {
        return encryptString(JSON.stringify(this.exportSnapshot(manager)), passphrase);
    }

    restoreSnapshot(
        manager: SqliteDatabaseManager,
        snapshot: DatabaseBackupSnapshot,
        options: { clearExisting?: boolean } = { clearExisting: true }
    ): void {
        if (snapshot?.formatVersion !== 1 || typeof snapshot.tables !== 'object') {
            throw new Error('Invalid backup snapshot format.');
        }

        const clearExisting = options.clearExisting !== false;
        const v2Tables = ['domain_records', 'audit_log', 'sync_outbox', 'sync_conflicts'] as const;

        manager.transaction(() => {
            if (clearExisting) {
                for (const table of ENTITY_TABLES) manager.db.prepare(`DELETE FROM ${table}`).run();
                manager.db.prepare('DELETE FROM knowledge_fts').run();
                for (const t of v2Tables) {
                    if (hasTable(manager, t)) manager.db.prepare(`DELETE FROM ${t}`).run();
                }
            }

            for (const table of ENTITY_TABLES) {
                const rows = snapshot.tables[table] ?? [];
                const stmt = manager.db.prepare(
                    `INSERT INTO ${table} (id, payload_json, updated_at, version)
                     VALUES (?, ?, ?, ?)
                     ON CONFLICT(id) DO UPDATE SET
                       payload_json = excluded.payload_json,
                       updated_at = excluded.updated_at,
                       version = excluded.version`
                );

                for (const row of rows) {
                    stmt.run(row.id, row.payloadJson, row.updatedAt, row.version);
                    manager.recordChangelog(table, row.id, 'upsert', row.version, row.payloadJson, row.updatedAt);
                    if (table === 'knowledge_items') {
                        const p = JSON.parse(row.payloadJson) as { id?: string; title?: string; content?: string; tags?: string[] };
                        if (p.id && p.title !== undefined && p.content !== undefined) {
                            upsertKnowledgeFts(manager.db, {
                                id: p.id,
                                title: p.title,
                                content: p.content,
                                tags: Array.isArray(p.tags) ? p.tags : []
                            });
                        }
                    }
                }
            }

            if (Array.isArray(snapshot.domainRecords) && hasTable(manager, 'domain_records')) {
                const stmt = manager.db.prepare(
                    `INSERT INTO domain_records
                     (collection, id, version, schema_version, deleted_at, created_at, updated_at, payload)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                     ON CONFLICT(collection, id) DO UPDATE SET
                       version = excluded.version, schema_version = excluded.schema_version,
                       deleted_at = excluded.deleted_at, updated_at = excluded.updated_at, payload = excluded.payload`
                );
                for (const r of snapshot.domainRecords) {
                    stmt.run(r.collection, r.id, r.version, r.schemaVersion, r.deletedAt, r.createdAt, r.updatedAt, r.payload);
                    manager.recordChangelog(
                        r.collection,
                        r.id,
                        r.deletedAt === null ? 'upsert' : 'delete',
                        r.version,
                        r.payload,
                        r.updatedAt,
                        r.deletedAt === null ? { deltaPayload: r.payload } : { deletedAt: r.deletedAt }
                    );
                }
            }

            if (Array.isArray(snapshot.auditLog) && hasTable(manager, 'audit_log')) {
                const stmt = manager.db.prepare(
                    `INSERT OR REPLACE INTO audit_log
                     (seq, timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
                );
                for (const r of snapshot.auditLog) {
                    stmt.run(r.seq, r.timestamp, r.actor, r.action, r.resource, r.outcome, r.prevHash, r.entryHash, r.details);
                }
            }

            if (Array.isArray(snapshot.syncOutbox) && hasTable(manager, 'sync_outbox')) {
                const stmt = manager.db.prepare(
                    `INSERT OR REPLACE INTO sync_outbox (seq, collection, entity_id, op, hlc, payload, synced)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`
                );
                for (const r of snapshot.syncOutbox) {
                    stmt.run(r.seq, r.collection, r.entityId, r.op, r.hlc, r.payload, r.synced);
                }
            }

            if (Array.isArray(snapshot.syncConflicts) && hasTable(manager, 'sync_conflicts')) {
                const stmt = manager.db.prepare(
                    `INSERT OR REPLACE INTO sync_conflicts
                     (id, collection, entity_id, local_hlc, remote_hlc, local_payload, remote_payload, status, resolved_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
                );
                for (const r of snapshot.syncConflicts) {
                    stmt.run(r.id, r.collection, r.entityId, r.localHlc, r.remoteHlc, r.localPayload, r.remotePayload, r.status, r.resolvedAt);
                }
            }
        });
    }

    restoreEncrypted(
        manager: SqliteDatabaseManager,
        envelope: EncryptedEnvelope,
        passphrase: string,
        options: { clearExisting?: boolean } = { clearExisting: true }
    ): DatabaseBackupSnapshot {
        const snapshot = JSON.parse(decryptString(envelope, passphrase)) as DatabaseBackupSnapshot;
        this.restoreSnapshot(manager, snapshot, options);
        return snapshot;
    }
}
