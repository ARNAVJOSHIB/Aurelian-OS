// src/security/AuditLog.ts
//
// Tamper-evident append-only SHA-256 hash-chained security audit log (RFC-010 §6).
// Persists to SQLite `audit_log` via SqliteDatabaseManager or runs in-memory when null.

import { createHash } from 'node:crypto';
import type { SqliteDatabaseManager } from '../storage/sqlite/SqliteDatabaseManager.ts';

export const AUDIT_GENESIS_HASH = '0'.repeat(64);

import type { PlatformService, ServiceId } from '../kernel/interfaces/index.ts';

export interface AuditRecordInput {
    readonly actor: string;
    readonly action: string;
    readonly resource: string;
    readonly outcome: string;
    readonly details?: Record<string, unknown> | string | null;
    readonly timestamp?: number;
}

export interface AuditEntry {
    readonly seq: number;
    readonly timestamp: number;
    readonly actor: string;
    readonly action: string;
    readonly resource: string;
    readonly outcome: string;
    readonly prevHash: string;
    readonly entryHash: string;
    readonly details?: Record<string, unknown> | string | null;
}

export interface AuditVerificationResult {
    readonly valid: boolean;
    readonly count: number;
    readonly brokenAtSeq?: number;
    readonly reason?: string;
}

interface RawAuditRow {
    seq: number;
    timestamp: number;
    actor: string;
    action: string;
    resource: string;
    outcome: string;
    prev_hash: string;
    entry_hash: string;
    details: string | null;
}

function assertNonEmpty(value: string, label: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new TypeError(`AuditLog ${label} must be a non-empty string.`);
    }
    return value.trim();
}

function serializeDetails(details: AuditRecordInput['details']): string | null {
    if (details === undefined || details === null) return null;
    return typeof details === 'string' ? details : JSON.stringify(details);
}

function parseDetails(raw: string | null): Record<string, unknown> | string | undefined {
    if (raw === null) return undefined;
    if (raw.startsWith('{') || raw.startsWith('[')) {
        try {
            return JSON.parse(raw) as Record<string, unknown>;
        } catch {
            return raw;
        }
    }
    return raw;
}

function computeEntryHash(
    timestamp: number,
    actor: string,
    action: string,
    resource: string,
    outcome: string,
    prevHash: string,
    detailsRaw: string | null
): string {
    return createHash('sha256')
        .update(JSON.stringify([timestamp, actor, action, resource, outcome, prevHash, detailsRaw]))
        .digest('hex');
}

function toAuditEntry(row: RawAuditRow): AuditEntry {
    const details = parseDetails(row.details);
    return {
        seq: row.seq,
        timestamp: row.timestamp,
        actor: row.actor,
        action: row.action,
        resource: row.resource,
        outcome: row.outcome,
        prevHash: row.prev_hash,
        entryHash: row.entry_hash,
        ...(details !== undefined ? { details } : {})
    };
}

export class AuditLog implements PlatformService {
    readonly id: ServiceId = 'service:audit';
    readonly name = 'Audit';
    readonly version = '0.1.0';
    readonly dependencies?: readonly ServiceId[] = undefined;

    readonly #db: SqliteDatabaseManager | null;
    readonly #memoryRows: RawAuditRow[] = [];
    #memorySeq = 0;

    constructor(db: SqliteDatabaseManager | null = null) {
        this.#db = db;
        if (this.#db !== null) {
            const exists = this.#db.db
                .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'audit_log'")
                .get();
            if (exists === undefined) {
                this.#db.migrate();
            }
        }
    }

    async initialize(): Promise<void> {
        // no-op: persistence happens per record()
    }

    async start(): Promise<void> {
        // no-op
    }

    async stop(): Promise<void> {
        // no-op
    }

    async dispose(): Promise<void> {
        // no-op: nothing to clean up
    }

    get storageMode(): 'sqlite' | 'memory' {
        return this.#db === null ? 'memory' : 'sqlite';
    }

    record(input: AuditRecordInput): AuditEntry {
        const actor = assertNonEmpty(input.actor, 'actor');
        const action = assertNonEmpty(input.action, 'action');
        const resource = assertNonEmpty(input.resource, 'resource');
        const outcome = assertNonEmpty(input.outcome, 'outcome');
        const timestamp =
            input.timestamp !== undefined && Number.isFinite(input.timestamp)
                ? input.timestamp
                : Date.now();
        const detailsRaw = serializeDetails(input.details);

        if (this.#db === null) {
            const prev = this.#memoryRows[this.#memoryRows.length - 1];
            const prevHash = prev ? prev.entry_hash : AUDIT_GENESIS_HASH;
            const entryHash = computeEntryHash(
                timestamp,
                actor,
                action,
                resource,
                outcome,
                prevHash,
                detailsRaw
            );
            this.#memorySeq += 1;
            const row: RawAuditRow = {
                seq: this.#memorySeq,
                timestamp,
                actor,
                action,
                resource,
                outcome,
                prev_hash: prevHash,
                entry_hash: entryHash,
                details: detailsRaw
            };
            this.#memoryRows.push(row);
            return toAuditEntry(row);
        }

        const db = this.#db;
        return db.transaction(() => {
            const last = db.db
                .prepare('SELECT entry_hash FROM audit_log ORDER BY seq DESC LIMIT 1')
                .get() as { entry_hash: string } | undefined;
            const prevHash = last ? last.entry_hash : AUDIT_GENESIS_HASH;
            const entryHash = computeEntryHash(
                timestamp,
                actor,
                action,
                resource,
                outcome,
                prevHash,
                detailsRaw
            );
            const res = db.db
                .prepare(
                    `INSERT INTO audit_log
                     (timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
                )
                .run(timestamp, actor, action, resource, outcome, prevHash, entryHash, detailsRaw);

            return toAuditEntry({
                seq: Number(res.lastInsertRowid),
                timestamp,
                actor,
                action,
                resource,
                outcome,
                prev_hash: prevHash,
                entry_hash: entryHash,
                details: detailsRaw
            });
        });
    }

    list(limit?: number): AuditEntry[] {
        if (limit !== undefined && limit <= 0) return [];

        if (this.#db === null) {
            const slice = limit === undefined ? this.#memoryRows : this.#memoryRows.slice(-limit);
            return slice.map(toAuditEntry);
        }

        const rows =
            limit === undefined
                ? (this.#db.db
                      .prepare(
                          `SELECT seq, timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details
                           FROM audit_log ORDER BY seq ASC`
                      )
                      .all() as unknown as RawAuditRow[])
                : (this.#db.db
                      .prepare(
                          `SELECT seq, timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details
                           FROM (
                               SELECT seq, timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details
                               FROM audit_log ORDER BY seq DESC LIMIT ?
                           ) ORDER BY seq ASC`
                      )
                      .all(limit) as unknown as RawAuditRow[]);

        return rows.map(toAuditEntry);
    }

    verifyChain(): AuditVerificationResult {
        const rows =
            this.#db === null
                ? this.#memoryRows
                : (this.#db.db
                      .prepare(
                          `SELECT seq, timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details
                           FROM audit_log ORDER BY seq ASC`
                      )
                      .all() as unknown as RawAuditRow[]);

        let expectedPrevHash = AUDIT_GENESIS_HASH;
        let prevSeq = -Infinity;

        for (const row of rows) {
            if (row.seq <= prevSeq) {
                return {
                    valid: false,
                    count: rows.length,
                    brokenAtSeq: row.seq,
                    reason: 'Non-monotonic sequence order detected.'
                };
            }
            if (row.prev_hash !== expectedPrevHash) {
                return {
                    valid: false,
                    count: rows.length,
                    brokenAtSeq: row.seq,
                    reason: 'Previous hash link mismatch.'
                };
            }
            const expectedHash = computeEntryHash(
                row.timestamp,
                row.actor,
                row.action,
                row.resource,
                row.outcome,
                row.prev_hash,
                row.details
            );
            if (row.entry_hash !== expectedHash) {
                return {
                    valid: false,
                    count: rows.length,
                    brokenAtSeq: row.seq,
                    reason: 'Entry SHA-256 hash mismatch.'
                };
            }
            expectedPrevHash = row.entry_hash;
            prevSeq = row.seq;
        }

        return { valid: true, count: rows.length };
    }
}
