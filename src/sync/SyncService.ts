// src/sync/SyncService.ts
//
// Phase 12 Local-First Synchronization: Hybrid Logical Clocks (HLC), portable delta packets
// with tombstones from SQLite `_sync_changelog` or in-memory adapter, offline outbox queuing,
// per-peer watermarks, and LWW / manual conflict detection + resolution (RFC-010 §7).

import { createHash, randomUUID } from 'node:crypto';
import type { IRepository } from '../storage/IRepository.ts';
import { cloneValidEntity } from '../storage/IRepository.ts';
import { ENTITY_TABLES } from '../storage/sqlite/migrations.ts';
import type { EntityTableName } from '../storage/sqlite/migrations.ts';
import type { SqliteDatabaseManager } from '../storage/sqlite/SqliteDatabaseManager.ts';
import { SqliteRepository } from '../storage/sqlite/SqliteRepository.ts';
import type { PlatformService, ServiceId } from '../kernel/interfaces/index.ts';

export type ConflictPolicy = 'lww' | 'manual';
export type ConflictWinner = 'local' | 'remote' | 'merged';

export interface ParsedHlc {
    readonly wallMs: number;
    readonly counter: number;
    readonly deviceId: string;
}

export interface SyncDeltaPacket {
    readonly seq?: number;
    readonly collection: string;
    readonly entityId: string;
    readonly op: 'upsert' | 'delete';
    readonly version: number;
    readonly hlc: string;
    readonly deviceId: string;
    readonly timestamp: number;
    readonly payload: Record<string, unknown> | null;
    readonly deletedAt: number | null;
    readonly baseHlc?: string | null;
    readonly resolvedFromHlcs?: readonly string[];
}

export interface SyncOutboxItem {
    readonly seq: number;
    readonly collection: string;
    readonly entityId: string;
    readonly op: 'upsert' | 'delete';
    readonly hlc: string;
    readonly payload: Record<string, unknown> | null;
    readonly synced: boolean;
}

export interface SyncConflict {
    readonly id: string;
    readonly collection: string;
    readonly entityId: string;
    readonly localHlc: string;
    readonly remoteHlc: string;
    readonly localPayload: Record<string, unknown> | null;
    readonly remotePayload: Record<string, unknown> | null;
    readonly status: 'pending' | 'resolved_local' | 'resolved_remote' | 'resolved_merged';
    readonly resolvedAt: number | null;
}

export interface SyncBatch {
    readonly deviceId: string;
    readonly watermarkSeq: number;
    readonly deltas: SyncDeltaPacket[];
}

export interface SyncApplyResult {
    readonly applied: number;
    readonly skipped: number;
    readonly conflicts: SyncConflict[];
    readonly hlc: string;
}

export interface SyncPushResult {
    readonly pushed: number;
    readonly watermarkSeq: number;
    readonly outboxDrained: number;
    readonly applyResult: SyncApplyResult;
}

export interface SyncPeer {
    readonly deviceId: string;
    applyRemoteDeltas(deltas: readonly SyncDeltaPacket[], fromDeviceId?: string): Promise<SyncApplyResult>;
    collectDeltasSince?(sinceSeq: number, forDeviceId?: string): Promise<SyncBatch>;
}

export interface SyncServiceOptions {
    readonly deviceId: string;
    readonly db?: SqliteDatabaseManager | null;
    readonly conflictPolicy?: ConflictPolicy;
    readonly now?: () => number;
}

interface EntityStateEntry {
    hlc: string;
    deviceId: string;
    op: 'upsert' | 'delete';
    version: number;
    payloadJson: string;
}

interface MemoryRecord {
    id: string;
    version: number;
    deletedAt: number | null;
    updatedAt: number;
    payload: Record<string, unknown> | null;
}

interface MemoryChangelogRow {
    seq: number;
    collection: string;
    entityId: string;
    op: 'upsert' | 'delete';
    version: number;
    timestamp: number;
    deviceId: string;
    hlc: string;
    baseHlc: string | null;
    payload: Record<string, unknown> | null;
    deletedAt: number | null;
    resolvedFromHlcs?: readonly string[];
}

const V1_TABLE_SET = new Set<string>(ENTITY_TABLES);

export function formatHlc(wallMs: number, counter: number, deviceId: string): string {
    if (!Number.isInteger(wallMs) || wallMs < 0) {
        throw new RangeError(`HLC wallMs must be a non-negative integer, got ${wallMs}.`);
    }
    if (!Number.isInteger(counter) || counter < 0) {
        throw new RangeError(`HLC counter must be a non-negative integer, got ${counter}.`);
    }
    if (typeof deviceId !== 'string' || deviceId.trim().length === 0) {
        throw new TypeError('HLC deviceId must be a non-empty string.');
    }
    return `${wallMs}:${counter}:${deviceId.trim()}`;
}

export function parseHlc(hlc: string): ParsedHlc {
    if (typeof hlc !== 'string') {
        throw new TypeError('HLC must be a string.');
    }
    const firstColon = hlc.indexOf(':');
    const secondColon = firstColon === -1 ? -1 : hlc.indexOf(':', firstColon + 1);
    if (firstColon <= 0 || secondColon <= firstColon + 1 || secondColon >= hlc.length - 1) {
        throw new TypeError(`Invalid HLC format "${hlc}". Expected "<wallMs>:<counter>:<deviceId>".`);
    }
    const wallMs = Number(hlc.slice(0, firstColon));
    const counter = Number(hlc.slice(firstColon + 1, secondColon));
    const deviceId = hlc.slice(secondColon + 1);
    if (!Number.isInteger(wallMs) || wallMs < 0 || !Number.isInteger(counter) || counter < 0 || !deviceId) {
        throw new TypeError(`Invalid HLC components in "${hlc}".`);
    }
    return { wallMs, counter, deviceId };
}

export function compareHlc(a: string, b: string): -1 | 0 | 1 {
    const pa = parseHlc(a);
    const pb = parseHlc(b);
    if (pa.wallMs !== pb.wallMs) return pa.wallMs < pb.wallMs ? -1 : 1;
    if (pa.counter !== pb.counter) return pa.counter < pb.counter ? -1 : 1;
    if (pa.deviceId !== pb.deviceId) return pa.deviceId < pb.deviceId ? -1 : 1;
    return 0;
}

export function nextHlc(prevHlc: string | null, deviceId: string, physicalMs = Date.now()): string {
    const wallNow = Math.max(0, Math.floor(physicalMs));
    if (prevHlc === null) {
        return formatHlc(wallNow, 0, deviceId);
    }
    const prev = parseHlc(prevHlc);
    if (wallNow > prev.wallMs) {
        return formatHlc(wallNow, 0, deviceId);
    }
    return formatHlc(prev.wallMs, prev.counter + 1, deviceId);
}

export function mergeHlc(
    localHlc: string | null,
    remoteHlc: string,
    deviceId: string,
    physicalMs = Date.now()
): string {
    const wallNow = Math.max(0, Math.floor(physicalMs));
    const remote = parseHlc(remoteHlc);
    if (localHlc === null) {
        if (wallNow > remote.wallMs) return formatHlc(wallNow, 0, deviceId);
        return formatHlc(remote.wallMs, remote.counter + 1, deviceId);
    }

    const local = parseHlc(localHlc);
    const maxWall = Math.max(local.wallMs, remote.wallMs, wallNow);
    if (maxWall === local.wallMs && maxWall === remote.wallMs) {
        return formatHlc(maxWall, Math.max(local.counter, remote.counter) + 1, deviceId);
    }
    if (maxWall === local.wallMs) {
        return formatHlc(maxWall, local.counter + 1, deviceId);
    }
    if (maxWall === remote.wallMs) {
        return formatHlc(maxWall, remote.counter + 1, deviceId);
    }
    return formatHlc(maxWall, 0, deviceId);
}

const keyOf = (collection: string, entityId: string): string => `${collection}\0${entityId}`;

const parseJsonPayload = (raw: string | null | undefined): Record<string, unknown> | null => {
    if (raw === null || raw === undefined || raw === 'null' || raw === '') return null;
    try {
        const parsed = JSON.parse(raw) as unknown;
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
};

export class SyncService implements SyncPeer, PlatformService {
    readonly id: ServiceId = 'service:sync';
    readonly name = 'Sync';
    readonly version = '0.1.0';
    readonly dependencies?: readonly ServiceId[] = undefined;

    readonly deviceId: string;
    readonly #db: SqliteDatabaseManager | null;
    readonly #policy: ConflictPolicy;
    readonly #now: () => number;

    #lastHlc: string | null = null;
    readonly #entityStates = new Map<string, EntityStateEntry>();
    readonly #peerPushWatermarks = new Map<string, number>();
    readonly #peerPullWatermarks = new Map<string, number>();
    readonly #changelogBaseHlc = new Map<number, string | null>();
    readonly #changelogResolvedHlcs = new Map<number, readonly string[]>();

    readonly #memoryStore = new Map<string, Map<string, MemoryRecord>>();
    readonly #memoryChangelog: MemoryChangelogRow[] = [];
    #memorySeq = 0;
    readonly #memoryOutbox: SyncOutboxItem[] = [];
    #memoryOutboxSeq = 0;
    readonly #memoryConflicts = new Map<string, SyncConflict>();

    constructor(options: SyncServiceOptions) {
        if (typeof options.deviceId !== 'string' || options.deviceId.trim().length === 0) {
            throw new TypeError('SyncService deviceId must be a non-empty string.');
        }
        this.deviceId = options.deviceId.trim();
        this.#db = options.db ?? null;
        this.#policy = options.conflictPolicy ?? 'manual';
        this.#now = options.now ?? (() => Date.now());

        if (this.#db !== null) {
            this.#ensureSchemaMigrated();
            this.#hydrateFromSqlite();
        }
    }

    async initialize(): Promise<void> {
        // no-op: HLC and state hydrated in constructor
    }

    async start(): Promise<void> {
        // no-op
    }

    async stop(): Promise<void> {
        // no-op
    }

    async dispose(): Promise<void> {
        // release held resources
        this.#entityStates.clear();
        this.#peerPushWatermarks.clear();
        this.#peerPullWatermarks.clear();
        this.#changelogBaseHlc.clear();
        this.#changelogResolvedHlcs.clear();
        this.#memoryStore.clear();
        this.#memoryChangelog.length = 0;
        this.#memoryOutbox.length = 0;
        this.#memoryConflicts.clear();
    }

    get conflictPolicy(): ConflictPolicy {
        return this.#policy;
    }

    get currentHlc(): string | null {
        return this.#lastHlc;
    }

    nextHlc(physicalMs = this.#now()): string {
        this.#lastHlc = nextHlc(this.#lastHlc, this.deviceId, physicalMs);
        return this.#lastHlc;
    }

    mergeHlc(remoteHlc: string, physicalMs = this.#now()): string {
        this.#lastHlc = mergeHlc(this.#lastHlc, remoteHlc, this.deviceId, physicalMs);
        return this.#lastHlc;
    }

    getPeerWatermark(peerDeviceId: string): number {
        return this.#peerPushWatermarks.get(peerDeviceId) ?? 0;
    }

    /** Returns an IRepository<T> backed by SQLite (when configured) or the in-memory sync store. */
    collection<T extends { id: string }>(name: string): IRepository<T> {
        const cleanName = name.trim();
        if (!cleanName) throw new TypeError('Collection name must be non-empty.');

        if (this.#db !== null) {
            if (V1_TABLE_SET.has(cleanName)) {
                return new SqliteRepository<T>(this.#db, cleanName as EntityTableName);
            }
            return new SqliteRepository<T>(this.#db, 'domain_records', { collection: cleanName });
        }

        return {
            getById: async (id: string): Promise<T | null> => {
                const entity = this.getEntity(cleanName, id);
                return entity === null ? null : (structuredClone(entity) as T);
            },
            getAll: async (): Promise<T[]> =>
                this.listEntities(cleanName).map(e => structuredClone(e) as T),
            save: async (entity: T): Promise<void> => {
                const cloned = cloneValidEntity(entity) as Record<string, unknown> & { id: string };
                this.recordLocalUpsert(cleanName, cloned);
            },
            delete: async (id: string): Promise<boolean> => {
                return this.recordLocalDelete(cleanName, id) !== null;
            }
        };
    }

    recordLocalUpsert(
        collection: string,
        entity: Record<string, unknown> & { id: string },
        explicitHlc?: string
    ): SyncDeltaPacket {
        const cloned = cloneValidEntity(entity);
        const now = this.#now();

        if (this.#db !== null) {
            this.#materializeLocalChangelog();
            const key = keyOf(collection, cloned.id);
            const prevState = this.#entityStates.get(key);
            const nextVersion = (prevState?.version ?? 0) + 1;
            const hlc = explicitHlc ?? this.nextHlc(now);
            const payloadJson = JSON.stringify(cloned);

            this.#db.transaction(() => {
                this.#upsertToSqlite(collection, cloned.id, cloned, nextVersion, now);
                this.#db!.recordChangelog(collection, cloned.id, 'upsert', nextVersion, payloadJson, now, {
                    deviceId: this.deviceId,
                    hlc,
                    deltaPayload: payloadJson
                });
            });

            const entries = this.#db.getChangelog(0);
            const last = entries[entries.length - 1]!;
            this.#changelogBaseHlc.set(last.seq, prevState?.hlc ?? null);
            this.#entityStates.set(key, {
                hlc,
                deviceId: this.deviceId,
                op: 'upsert',
                version: nextVersion,
                payloadJson
            });
            return this.#entryToPacket(last, prevState?.hlc ?? null);
        }

        const key = keyOf(collection, cloned.id);
        const prevState = this.#entityStates.get(key);
        const colMap = this.#getOrCreateMemoryCollection(collection);
        const existing = colMap.get(cloned.id);
        const nextVersion = (existing?.version ?? 0) + 1;
        const hlc = explicitHlc ?? this.nextHlc(now);

        colMap.set(cloned.id, {
            id: cloned.id,
            version: nextVersion,
            deletedAt: null,
            updatedAt: now,
            payload: cloned
        });

        this.#memorySeq += 1;
        const row: MemoryChangelogRow = {
            seq: this.#memorySeq,
            collection,
            entityId: cloned.id,
            op: 'upsert',
            version: nextVersion,
            timestamp: now,
            deviceId: this.deviceId,
            hlc,
            baseHlc: prevState?.hlc ?? null,
            payload: cloned,
            deletedAt: null
        };
        this.#memoryChangelog.push(row);
        this.#entityStates.set(key, {
            hlc,
            deviceId: this.deviceId,
            op: 'upsert',
            version: nextVersion,
            payloadJson: JSON.stringify(cloned)
        });

        return {
            seq: row.seq,
            collection,
            entityId: cloned.id,
            op: 'upsert',
            version: nextVersion,
            hlc,
            deviceId: this.deviceId,
            timestamp: now,
            payload: structuredClone(cloned),
            deletedAt: null,
            baseHlc: row.baseHlc
        };
    }

    recordLocalDelete(collection: string, entityId: string): SyncDeltaPacket | null {
        const now = this.#now();

        if (this.#db !== null) {
            this.#materializeLocalChangelog();
            const existing = this.getEntity(collection, entityId);
            if (!existing) return null;
            this.#deleteFromSqlite(collection, entityId, now, true);
            this.#materializeLocalChangelog();
            const entries = this.#db.getChangelog(0);
            const last = entries[entries.length - 1]!;
            return this.#entryToPacket(last, this.#changelogBaseHlc.get(last.seq) ?? null);
        }

        const colMap = this.#memoryStore.get(collection);
        const existing = colMap?.get(entityId);
        if (!existing || existing.deletedAt !== null) return null;

        const key = keyOf(collection, entityId);
        const prevState = this.#entityStates.get(key);
        const nextVersion = existing.version + 1;
        const hlc = this.nextHlc(now);

        colMap!.set(entityId, {
            id: entityId,
            version: nextVersion,
            deletedAt: now,
            updatedAt: now,
            payload: null
        });

        this.#memorySeq += 1;
        const row: MemoryChangelogRow = {
            seq: this.#memorySeq,
            collection,
            entityId,
            op: 'delete',
            version: nextVersion,
            timestamp: now,
            deviceId: this.deviceId,
            hlc,
            baseHlc: prevState?.hlc ?? null,
            payload: null,
            deletedAt: now
        };
        this.#memoryChangelog.push(row);
        this.#entityStates.set(key, {
            hlc,
            deviceId: this.deviceId,
            op: 'delete',
            version: nextVersion,
            payloadJson: 'null'
        });

        return {
            seq: row.seq,
            collection,
            entityId,
            op: 'delete',
            version: nextVersion,
            hlc,
            deviceId: this.deviceId,
            timestamp: now,
            payload: null,
            deletedAt: now,
            baseHlc: row.baseHlc
        };
    }

    getEntity(collection: string, entityId: string): Record<string, unknown> | null {
        if (this.#db === null) {
            const rec = this.#memoryStore.get(collection)?.get(entityId);
            if (!rec || rec.deletedAt !== null || rec.payload === null) return null;
            return structuredClone(rec.payload);
        }

        if (V1_TABLE_SET.has(collection)) {
            const row = this.#db.db
                .prepare(`SELECT payload_json AS json FROM ${collection} WHERE id = ?`)
                .get(entityId) as { json: string } | undefined;
            return row ? parseJsonPayload(row.json) : null;
        }

        const row = this.#db.db
            .prepare(
                'SELECT payload AS json FROM domain_records WHERE collection = ? AND id = ? AND deleted_at IS NULL'
            )
            .get(collection, entityId) as { json: string } | undefined;
        return row ? parseJsonPayload(row.json) : null;
    }

    listEntities(collection: string): Array<Record<string, unknown>> {
        if (this.#db === null) {
            const colMap = this.#memoryStore.get(collection);
            if (!colMap) return [];
            const out: Array<Record<string, unknown>> = [];
            for (const rec of colMap.values()) {
                if (rec.deletedAt === null && rec.payload !== null) {
                    out.push(structuredClone(rec.payload));
                }
            }
            return out;
        }

        if (V1_TABLE_SET.has(collection)) {
            const rows = this.#db.db
                .prepare(`SELECT payload_json AS json FROM ${collection} ORDER BY rowid ASC`)
                .all() as Array<{ json: string }>;
            return rows.map(r => parseJsonPayload(r.json)).filter((v): v is Record<string, unknown> => v !== null);
        }

        const rows = this.#db.db
            .prepare(
                'SELECT payload AS json FROM domain_records WHERE collection = ? AND deleted_at IS NULL ORDER BY rowid ASC'
            )
            .all(collection) as Array<{ json: string }>;
        return rows.map(r => parseJsonPayload(r.json)).filter((v): v is Record<string, unknown> => v !== null);
    }

    enqueueOffline(input: {
        readonly collection: string;
        readonly entityId: string;
        readonly op: 'upsert' | 'delete';
        readonly payload?: Record<string, unknown> | null;
        readonly hlc?: string;
        readonly applyLocal?: boolean;
    }): SyncOutboxItem {
        const hlc = input.hlc ?? this.nextHlc();
        const payload = input.op === 'delete' ? null : (input.payload ?? { id: input.entityId });
        const payloadJson = payload === null ? null : JSON.stringify(payload);

        if (input.applyLocal) {
            if (input.op === 'upsert' && payload !== null) {
                this.recordLocalUpsert(input.collection, { ...payload, id: input.entityId }, hlc);
            } else if (input.op === 'delete') {
                this.recordLocalDelete(input.collection, input.entityId);
            }
        }

        if (this.#db === null) {
            this.#memoryOutboxSeq += 1;
            const item: SyncOutboxItem = {
                seq: this.#memoryOutboxSeq,
                collection: input.collection,
                entityId: input.entityId,
                op: input.op,
                hlc,
                payload: payload === null ? null : structuredClone(payload),
                synced: false
            };
            this.#memoryOutbox.push(item);
            return structuredClone(item);
        }

        const res = this.#db.db
            .prepare(
                `INSERT INTO sync_outbox (collection, entity_id, op, hlc, payload, synced)
                 VALUES (?, ?, ?, ?, ?, 0)`
            )
            .run(input.collection, input.entityId, input.op, hlc, payloadJson);

        return {
            seq: Number(res.lastInsertRowid),
            collection: input.collection,
            entityId: input.entityId,
            op: input.op,
            hlc,
            payload: payload === null ? null : structuredClone(payload),
            synced: false
        };
    }

    listOutbox(includeSynced = false): SyncOutboxItem[] {
        if (this.#db === null) {
            const list = includeSynced
                ? this.#memoryOutbox
                : this.#memoryOutbox.filter(item => !item.synced);
            return list.map(item => structuredClone(item));
        }

        const sql = includeSynced
            ? 'SELECT seq, collection, entity_id, op, hlc, payload, synced FROM sync_outbox ORDER BY seq ASC'
            : 'SELECT seq, collection, entity_id, op, hlc, payload, synced FROM sync_outbox WHERE synced = 0 ORDER BY seq ASC';

        const rows = this.#db.db.prepare(sql).all() as Array<{
            seq: number;
            collection: string;
            entity_id: string;
            op: 'upsert' | 'delete';
            hlc: string;
            payload: string | null;
            synced: number;
        }>;

        return rows.map(r => ({
            seq: r.seq,
            collection: r.collection,
            entityId: r.entity_id,
            op: r.op,
            hlc: r.hlc,
            payload: parseJsonPayload(r.payload),
            synced: r.synced === 1
        }));
    }

    collectDeltas(sinceSeq = 0, forDeviceId?: string): SyncBatch {
        if (this.#db !== null) {
            this.#materializeLocalChangelog();
            const entries = this.#db.getChangelog(sinceSeq);
            const rawPackets: SyncDeltaPacket[] = [];
            let watermarkSeq = sinceSeq;

            for (const entry of entries) {
                if (entry.seq > watermarkSeq) watermarkSeq = entry.seq;
                const originDevice = entry.deviceId ?? this.deviceId;
                if (forDeviceId !== undefined && originDevice === forDeviceId) continue;
                rawPackets.push(this.#entryToPacket(entry, this.#changelogBaseHlc.get(entry.seq) ?? null));
            }
            return {
                deviceId: this.deviceId,
                watermarkSeq,
                deltas: this.#pruneSupersededInBatch(rawPackets)
            };
        }

        let watermarkSeq = sinceSeq;
        const rawPackets: SyncDeltaPacket[] = [];
        for (const row of this.#memoryChangelog) {
            if (row.seq <= sinceSeq) continue;
            if (row.seq > watermarkSeq) watermarkSeq = row.seq;
            if (forDeviceId !== undefined && row.deviceId === forDeviceId) continue;
            rawPackets.push({
                seq: row.seq,
                collection: row.collection,
                entityId: row.entityId,
                op: row.op,
                version: row.version,
                hlc: row.hlc,
                deviceId: row.deviceId,
                timestamp: row.timestamp,
                payload: row.payload === null ? null : structuredClone(row.payload),
                deletedAt: row.deletedAt,
                baseHlc: row.baseHlc,
                ...(row.resolvedFromHlcs ? { resolvedFromHlcs: [...row.resolvedFromHlcs] } : {})
            });
        }
        return {
            deviceId: this.deviceId,
            watermarkSeq,
            deltas: this.#pruneSupersededInBatch(rawPackets)
        };
    }

    async collectDeltasSince(sinceSeq = 0, forDeviceId?: string): Promise<SyncBatch> {
        return this.collectDeltas(sinceSeq, forDeviceId);
    }

    async pushToPeer(peer: SyncPeer): Promise<SyncPushResult> {
        const sinceSeq = this.getPeerWatermark(peer.deviceId);
        const batch = this.collectDeltas(sinceSeq, peer.deviceId);
        const pendingOutbox = this.listOutbox(false);

        const seenKeys = new Set(batch.deltas.map(d => `${d.collection}\0${d.entityId}\0${d.hlc}`));
        const outboxDeltas: SyncDeltaPacket[] = pendingOutbox
            .filter(item => !seenKeys.has(`${item.collection}\0${item.entityId}\0${item.hlc}`))
            .map(item => {
                const parsed = parseHlc(item.hlc);
                const key = keyOf(item.collection, item.entityId);
                const known = this.#entityStates.get(key);
                return {
                    collection: item.collection,
                    entityId: item.entityId,
                    op: item.op,
                    version: (known?.version ?? 0) + 1,
                    hlc: item.hlc,
                    deviceId: parsed.deviceId,
                    timestamp: parsed.wallMs,
                    payload: item.payload,
                    deletedAt: item.op === 'delete' ? parsed.wallMs : null,
                    baseHlc: known?.hlc ?? null
                };
            });

        const allDeltas = [...batch.deltas, ...outboxDeltas];
        const applyResult = await peer.applyRemoteDeltas(allDeltas, this.deviceId);

        this.#savePeerWatermark(peer.deviceId, 'push', batch.watermarkSeq);
        if (pendingOutbox.length > 0) {
            this.#markOutboxSynced(pendingOutbox.map(item => item.seq));
        }

        return {
            pushed: allDeltas.length,
            watermarkSeq: batch.watermarkSeq,
            outboxDrained: pendingOutbox.length,
            applyResult
        };
    }

    async pullFromPeer(peer: SyncPeer): Promise<SyncApplyResult> {
        if (!peer.collectDeltasSince) {
            throw new Error(`Peer "${peer.deviceId}" does not implement collectDeltasSince().`);
        }
        const sinceSeq = this.#peerPullWatermarks.get(peer.deviceId) ?? 0;
        const batch = await peer.collectDeltasSince(sinceSeq, this.deviceId);
        const res = await this.applyRemoteDeltas(batch.deltas, peer.deviceId);
        this.#savePeerWatermark(peer.deviceId, 'pull', batch.watermarkSeq);
        return res;
    }

    async applyRemoteDeltas(
        deltas: readonly SyncDeltaPacket[],
        _fromDeviceId?: string
    ): Promise<SyncApplyResult> {
        if (this.#db !== null) {
            this.#materializeLocalChangelog();
        }

        let applied = 0;
        let skipped = 0;
        const conflicts: SyncConflict[] = [];

        const applyAll = (): void => {
            for (const delta of deltas) {
                this.mergeHlc(delta.hlc);
                const key = keyOf(delta.collection, delta.entityId);
                const local = this.#entityStates.get(key);
                const remotePayload =
                    delta.op === 'delete' ? null : (delta.payload ?? { id: delta.entityId });
                const remotePayloadJson = JSON.stringify(remotePayload);

                if (!local) {
                    this.#applyAcceptedRemoteDelta(delta, remotePayload, remotePayloadJson);
                    applied += 1;
                    continue;
                }

                if (local.hlc === delta.hlc && local.op === delta.op && local.payloadJson === remotePayloadJson) {
                    skipped += 1;
                    continue;
                }

                if (local.op === delta.op && local.payloadJson === remotePayloadJson) {
                    if (compareHlc(delta.hlc, local.hlc) > 0) {
                        local.hlc = delta.hlc;
                        local.deviceId = delta.deviceId;
                    }
                    skipped += 1;
                    continue;
                }

                const remoteDominates =
                    delta.resolvedFromHlcs !== undefined && delta.resolvedFromHlcs.includes(local.hlc)
                        ? compareHlc(delta.hlc, local.hlc) > 0
                        : delta.baseHlc !== undefined
                            ? delta.baseHlc === local.hlc && compareHlc(delta.hlc, local.hlc) > 0
                            : compareHlc(delta.hlc, local.hlc) > 0;

                if (remoteDominates) {
                    this.#applyAcceptedRemoteDelta(delta, remotePayload, remotePayloadJson);
                    if (delta.resolvedFromHlcs !== undefined) {
                        this.#closeSupersededConflicts(delta);
                    }
                    applied += 1;
                    continue;
                }

                // True concurrent or out-of-order conflict.
                if (this.#policy === 'lww') {
                    if (compareHlc(delta.hlc, local.hlc) > 0) {
                        this.#applyAcceptedRemoteDelta(delta, remotePayload, remotePayloadJson);
                        applied += 1;
                    } else {
                        skipped += 1;
                    }
                    continue;
                }

                const conflict: SyncConflict = {
                    id: `conflict-${randomUUID()}`,
                    collection: delta.collection,
                    entityId: delta.entityId,
                    localHlc: local.hlc,
                    remoteHlc: delta.hlc,
                    localPayload: parseJsonPayload(local.payloadJson),
                    remotePayload: remotePayload === null ? null : structuredClone(remotePayload),
                    status: 'pending',
                    resolvedAt: null
                };
                this.#saveConflict(conflict);
                conflicts.push(conflict);
            }
        };

        if (this.#db !== null) {
            this.#db.transaction(applyAll);
        } else {
            applyAll();
        }

        return {
            applied,
            skipped,
            conflicts,
            hlc: this.#lastHlc ?? this.nextHlc()
        };
    }

    listConflicts(status: 'pending' | 'all' = 'pending'): SyncConflict[] {
        if (this.#db === null) {
            const list = [...this.#memoryConflicts.values()];
            return (status === 'pending' ? list.filter(c => c.status === 'pending') : list).map(c =>
                structuredClone(c)
            );
        }

        const sql =
            status === 'pending'
                ? `SELECT id, collection, entity_id, local_hlc, remote_hlc, local_payload, remote_payload, status, resolved_at
                   FROM sync_conflicts WHERE status = 'pending' ORDER BY rowid ASC`
                : `SELECT id, collection, entity_id, local_hlc, remote_hlc, local_payload, remote_payload, status, resolved_at
                   FROM sync_conflicts ORDER BY rowid ASC`;

        const rows = this.#db.db.prepare(sql).all() as Array<{
            id: string;
            collection: string;
            entity_id: string;
            local_hlc: string;
            remote_hlc: string;
            local_payload: string;
            remote_payload: string;
            status: SyncConflict['status'];
            resolved_at: number | null;
        }>;

        return rows.map(r => ({
            id: r.id,
            collection: r.collection,
            entityId: r.entity_id,
            localHlc: r.local_hlc,
            remoteHlc: r.remote_hlc,
            localPayload: parseJsonPayload(r.local_payload),
            remotePayload: parseJsonPayload(r.remote_payload),
            status: r.status,
            resolvedAt: r.resolved_at
        }));
    }

    resolveConflict(
        conflictId: string,
        winner: ConflictWinner,
        mergedPayload?: Record<string, unknown> | null
    ): SyncConflict {
        const conflict = this.listConflicts('all').find(c => c.id === conflictId);
        if (!conflict) {
            throw new Error(`Sync conflict "${conflictId}" not found.`);
        }
        if (conflict.status !== 'pending') {
            throw new Error(`Sync conflict "${conflictId}" is already resolved (${conflict.status}).`);
        }

        let winningPayload: Record<string, unknown> | null;
        if (winner === 'local') {
            winningPayload = conflict.localPayload;
        } else if (winner === 'remote') {
            winningPayload = conflict.remotePayload;
        } else if (winner === 'merged') {
            if (mergedPayload === undefined) {
                throw new TypeError('mergedPayload must be provided when winner is "merged".');
            }
            winningPayload = mergedPayload === null ? null : { ...mergedPayload, id: conflict.entityId };
        } else {
            throw new TypeError(`Unsupported conflict winner "${String(winner)}".`);
        }

        const resolvedAt = this.#now();
        this.mergeHlc(conflict.localHlc, resolvedAt);
        this.mergeHlc(conflict.remoteHlc, resolvedAt);
        const resolvedHlc = this.nextHlc(resolvedAt);
        const status: SyncConflict['status'] = `resolved_${winner}`;
        const key = keyOf(conflict.collection, conflict.entityId);
        const existingState = this.#entityStates.get(key);
        const nextVersion = (existingState?.version ?? 0) + 1;
        const op: 'upsert' | 'delete' = winningPayload === null ? 'delete' : 'upsert';
        const payloadJson = JSON.stringify(winningPayload);

        const applyResolution = (): void => {
            if (this.#db !== null) {
                if (op === 'upsert' && winningPayload !== null) {
                    this.#upsertToSqlite(conflict.collection, conflict.entityId, winningPayload, nextVersion, resolvedAt);
                    this.#db.recordChangelog(conflict.collection, conflict.entityId, 'upsert', nextVersion, payloadJson, resolvedAt, {
                        deviceId: this.deviceId,
                        hlc: resolvedHlc,
                        deltaPayload: payloadJson
                    });
                } else {
                    this.#deleteFromSqlite(conflict.collection, conflict.entityId, resolvedAt, false);
                    this.#db.recordChangelog(conflict.collection, conflict.entityId, 'delete', nextVersion, '{}', resolvedAt, {
                        deviceId: this.deviceId,
                        hlc: resolvedHlc,
                        deletedAt: resolvedAt
                    });
                }
                const entries = this.#db.getChangelog(0);
                const last = entries[entries.length - 1];
                if (last) {
                    this.#changelogBaseHlc.set(last.seq, conflict.localHlc);
                    this.#changelogResolvedHlcs.set(last.seq, [conflict.localHlc, conflict.remoteHlc]);
                }

                this.#db.db
                    .prepare('UPDATE sync_conflicts SET status = ?, resolved_at = ? WHERE id = ?')
                    .run(status, resolvedAt, conflictId);
            } else {
                const colMap = this.#getOrCreateMemoryCollection(conflict.collection);
                colMap.set(conflict.entityId, {
                    id: conflict.entityId,
                    version: nextVersion,
                    deletedAt: op === 'delete' ? resolvedAt : null,
                    updatedAt: resolvedAt,
                    payload: winningPayload === null ? null : structuredClone(winningPayload)
                });
                this.#memorySeq += 1;
                this.#memoryChangelog.push({
                    seq: this.#memorySeq,
                    collection: conflict.collection,
                    entityId: conflict.entityId,
                    op,
                    version: nextVersion,
                    timestamp: resolvedAt,
                    deviceId: this.deviceId,
                    hlc: resolvedHlc,
                    baseHlc: conflict.localHlc,
                    payload: winningPayload === null ? null : structuredClone(winningPayload),
                    deletedAt: op === 'delete' ? resolvedAt : null,
                    resolvedFromHlcs: [conflict.localHlc, conflict.remoteHlc]
                });
                this.#memoryConflicts.set(conflictId, {
                    ...conflict,
                    status,
                    resolvedAt
                });
            }

            this.#entityStates.set(key, {
                hlc: resolvedHlc,
                deviceId: this.deviceId,
                op,
                version: nextVersion,
                payloadJson
            });
        };

        if (this.#db !== null) {
            this.#db.transaction(applyResolution);
        } else {
            applyResolution();
        }

        return {
            ...conflict,
            status,
            resolvedAt
        };
    }

    #ensureSchemaMigrated(): void {
        if (this.#db === null) return;
        const exists = this.#db.db
            .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sync_conflicts'")
            .get();
        if (exists === undefined) {
            this.#db.migrate();
        }
    }

    #hydrateFromSqlite(): void {
        if (this.#db === null) return;
        const watermarkRows = this.#db.db
            .prepare(
                `SELECT id, payload FROM domain_records WHERE collection = '_sync_meta' AND deleted_at IS NULL`
            )
            .all() as Array<{ id: string; payload: string }>;
        for (const row of watermarkRows) {
            if (!row.id.startsWith('watermark:')) continue;
            const peerId = row.id.slice('watermark:'.length);
            const parsed = parseJsonPayload(row.payload);
            if (typeof parsed?.['push'] === 'number') this.#peerPushWatermarks.set(peerId, parsed['push']);
            if (typeof parsed?.['pull'] === 'number') this.#peerPullWatermarks.set(peerId, parsed['pull']);
        }

        const resolvedRows = this.#db.db
            .prepare(
                `SELECT collection, entity_id, local_hlc, remote_hlc, resolved_at
                 FROM sync_conflicts WHERE status != 'pending' AND resolved_at IS NOT NULL`
            )
            .all() as Array<{
            collection: string;
            entity_id: string;
            local_hlc: string;
            remote_hlc: string;
            resolved_at: number;
        }>;
        const resolvedByKeyTime = new Map<string, readonly string[]>();
        for (const r of resolvedRows) {
            resolvedByKeyTime.set(`${r.collection}\0${r.entity_id}\0${r.resolved_at}`, [
                r.local_hlc,
                r.remote_hlc
            ]);
        }

        const entries = this.#db.getChangelog(0);
        for (const entry of entries) {
            if (!entry.hlc) continue;
            if (this.#lastHlc === null || compareHlc(entry.hlc, this.#lastHlc) > 0) {
                this.#lastHlc = entry.hlc;
            }
            const key = keyOf(entry.tableName, entry.entityId);
            const prev = this.#entityStates.get(key);
            this.#changelogBaseHlc.set(entry.seq, prev?.hlc ?? null);
            const resolvedFrom = resolvedByKeyTime.get(`${key}\0${entry.timestamp}`);
            if (resolvedFrom) {
                this.#changelogResolvedHlcs.set(entry.seq, resolvedFrom);
            }

            const payload =
                entry.op === 'delete'
                    ? null
                    : (parseJsonPayload(entry.deltaPayload) ?? this.getEntity(entry.tableName, entry.entityId));
            this.#entityStates.set(key, {
                hlc: entry.hlc,
                deviceId: entry.deviceId ?? this.deviceId,
                op: entry.op,
                version: entry.version,
                payloadJson: JSON.stringify(payload)
            });
        }
    }

    #savePeerWatermark(peerDeviceId: string, direction: 'push' | 'pull', seq: number): void {
        if (direction === 'push') this.#peerPushWatermarks.set(peerDeviceId, seq);
        else this.#peerPullWatermarks.set(peerDeviceId, seq);

        if (this.#db === null) return;
        const now = this.#now();
        const payload = JSON.stringify({
            push: this.#peerPushWatermarks.get(peerDeviceId) ?? 0,
            pull: this.#peerPullWatermarks.get(peerDeviceId) ?? 0
        });
        this.#db.db
            .prepare(
                `INSERT INTO domain_records
                 (collection, id, version, schema_version, deleted_at, created_at, updated_at, payload)
                 VALUES ('_sync_meta', ?, 1, 1, NULL, ?, ?, ?)
                 ON CONFLICT(collection, id) DO UPDATE SET
                   updated_at = excluded.updated_at,
                   payload = excluded.payload`
            )
            .run(`watermark:${peerDeviceId}`, now, now, payload);
    }

    #pruneSupersededInBatch(packets: readonly SyncDeltaPacket[]): SyncDeltaPacket[] {
        const latestResolvedHlcByKey = new Map<string, string>();
        for (const pkt of packets) {
            if (!pkt.resolvedFromHlcs) continue;
            const k = keyOf(pkt.collection, pkt.entityId);
            const prev = latestResolvedHlcByKey.get(k);
            if (!prev || compareHlc(pkt.hlc, prev) > 0) {
                latestResolvedHlcByKey.set(k, pkt.hlc);
            }
        }
        if (latestResolvedHlcByKey.size === 0) return [...packets];
        return packets.filter(pkt => {
            const cutoff = latestResolvedHlcByKey.get(keyOf(pkt.collection, pkt.entityId));
            return cutoff === undefined || compareHlc(pkt.hlc, cutoff) >= 0;
        });
    }

    #closeSupersededConflicts(delta: SyncDeltaPacket): void {
        if (!delta.resolvedFromHlcs) return;
        const covered = new Set(delta.resolvedFromHlcs);
        const now = delta.timestamp || this.#now();
        if (this.#db === null) {
            for (const [id, c] of this.#memoryConflicts.entries()) {
                if (
                    c.status === 'pending' &&
                    c.collection === delta.collection &&
                    c.entityId === delta.entityId &&
                    covered.has(c.localHlc)
                ) {
                    this.#memoryConflicts.set(id, { ...c, status: 'resolved_remote', resolvedAt: now });
                }
            }
            return;
        }
        const pending = this.listConflicts('pending').filter(
            c => c.collection === delta.collection && c.entityId === delta.entityId && covered.has(c.localHlc)
        );
        for (const c of pending) {
            this.#db.db
                .prepare('UPDATE sync_conflicts SET status = ?, resolved_at = ? WHERE id = ?')
                .run('resolved_remote', now, c.id);
        }
    }

    #materializeLocalChangelog(): void {
        if (this.#db === null) return;
        const db = this.#db;
        const entries = db.getChangelog(0);
        const missing = entries.filter(e => !e.hlc);
        if (missing.length === 0) return;

        db.transaction(() => {
            const updateStmt = db.db.prepare(
                'UPDATE _sync_changelog SET device_id = ?, hlc = ?, delta_payload = COALESCE(delta_payload, ?) WHERE seq = ?'
            );
            for (const entry of missing) {
                const key = keyOf(entry.tableName, entry.entityId);
                const prev = this.#entityStates.get(key);
                this.#changelogBaseHlc.set(entry.seq, prev?.hlc ?? null);

                const hlc = this.nextHlc(entry.timestamp);
                const payload =
                    entry.op === 'delete'
                        ? null
                        : (parseJsonPayload(entry.deltaPayload) ?? this.getEntity(entry.tableName, entry.entityId));
                const payloadJson = payload === null ? null : JSON.stringify(payload);
                updateStmt.run(this.deviceId, hlc, payloadJson, entry.seq);

                this.#entityStates.set(key, {
                    hlc,
                    deviceId: this.deviceId,
                    op: entry.op,
                    version: entry.version,
                    payloadJson: JSON.stringify(payload)
                });
            }
        });
    }

    #entryToPacket(
        entry: ReturnType<SqliteDatabaseManager['getChangelog']>[number],
        baseHlc: string | null
    ): SyncDeltaPacket {
        const payload =
            entry.op === 'delete'
                ? null
                : (parseJsonPayload(entry.deltaPayload) ?? this.getEntity(entry.tableName, entry.entityId));
        const resolvedFrom = this.#changelogResolvedHlcs.get(entry.seq);
        return {
            seq: entry.seq,
            collection: entry.tableName,
            entityId: entry.entityId,
            op: entry.op,
            version: entry.version,
            hlc: entry.hlc ?? formatHlc(entry.timestamp, entry.seq, this.deviceId),
            deviceId: entry.deviceId ?? this.deviceId,
            timestamp: entry.timestamp,
            payload,
            deletedAt: entry.op === 'delete' ? (entry.deletedAt ?? entry.timestamp) : null,
            baseHlc,
            ...(resolvedFrom ? { resolvedFromHlcs: [...resolvedFrom] } : {})
        };
    }

    #applyAcceptedRemoteDelta(
        delta: SyncDeltaPacket,
        remotePayload: Record<string, unknown> | null,
        remotePayloadJson: string
    ): void {
        const key = keyOf(delta.collection, delta.entityId);
        const prev = this.#entityStates.get(key);
        const ts = delta.timestamp || this.#now();

        if (this.#db !== null) {
            if (delta.op === 'upsert' && remotePayload !== null) {
                this.#upsertToSqlite(delta.collection, delta.entityId, remotePayload, delta.version, ts);
                this.#db.db
                    .prepare(
                        `INSERT INTO _sync_changelog
                         (table_name, entity_id, op, version, payload_hash, timestamp, device_id, hlc, delta_payload, deleted_at)
                         VALUES (?, ?, 'upsert', ?, ?, ?, ?, ?, ?, NULL)`
                    )
                    .run(
                        delta.collection,
                        delta.entityId,
                        delta.version,
                        createHash('sha256').update(remotePayloadJson).digest('hex'),
                        ts,
                        delta.deviceId,
                        delta.hlc,
                        remotePayloadJson
                    );
            } else {
                const deletedAt = delta.deletedAt ?? ts;
                this.#deleteFromSqlite(delta.collection, delta.entityId, deletedAt, false);
                this.#db.db
                    .prepare(
                        `INSERT INTO _sync_changelog
                         (table_name, entity_id, op, version, payload_hash, timestamp, device_id, hlc, delta_payload, deleted_at)
                         VALUES (?, ?, 'delete', ?, ?, ?, ?, ?, NULL, ?)`
                    )
                    .run(
                        delta.collection,
                        delta.entityId,
                        delta.version,
                        createHash('sha256').update('{}').digest('hex'),
                        ts,
                        delta.deviceId,
                        delta.hlc,
                        deletedAt
                    );
            }

            const lastRow = this.#db.db
                .prepare('SELECT MAX(seq) AS maxSeq FROM _sync_changelog')
                .get() as { maxSeq: number } | undefined;
            if (lastRow?.maxSeq) {
                this.#changelogBaseHlc.set(lastRow.maxSeq, prev?.hlc ?? null);
            }
        } else {
            const colMap = this.#getOrCreateMemoryCollection(delta.collection);
            colMap.set(delta.entityId, {
                id: delta.entityId,
                version: delta.version,
                deletedAt: delta.op === 'delete' ? (delta.deletedAt ?? ts) : null,
                updatedAt: ts,
                payload: remotePayload === null ? null : structuredClone(remotePayload)
            });
            this.#memorySeq += 1;
            this.#memoryChangelog.push({
                seq: this.#memorySeq,
                collection: delta.collection,
                entityId: delta.entityId,
                op: delta.op,
                version: delta.version,
                timestamp: ts,
                deviceId: delta.deviceId,
                hlc: delta.hlc,
                baseHlc: prev?.hlc ?? null,
                payload: remotePayload === null ? null : structuredClone(remotePayload),
                deletedAt: delta.op === 'delete' ? (delta.deletedAt ?? ts) : null
            });
        }

        this.#entityStates.set(key, {
            hlc: delta.hlc,
            deviceId: delta.deviceId,
            op: delta.op,
            version: delta.version,
            payloadJson: remotePayloadJson
        });
    }

    #upsertToSqlite(
        collection: string,
        entityId: string,
        payload: Record<string, unknown>,
        version: number,
        now: number
    ): void {
        if (this.#db === null) return;
        const json = JSON.stringify({ ...payload, id: entityId });
        if (V1_TABLE_SET.has(collection)) {
            this.#db.db
                .prepare(
                    `INSERT INTO ${collection} (id, payload_json, updated_at, version)
                     VALUES (?, ?, ?, ?)
                     ON CONFLICT(id) DO UPDATE SET
                       payload_json = excluded.payload_json,
                       updated_at = excluded.updated_at,
                       version = excluded.version`
                )
                .run(entityId, json, now, version);
            return;
        }
        this.#db.db
            .prepare(
                `INSERT INTO domain_records
                 (collection, id, version, schema_version, deleted_at, created_at, updated_at, payload)
                 VALUES (?, ?, ?, 1, NULL, ?, ?, ?)
                 ON CONFLICT(collection, id) DO UPDATE SET
                   version = excluded.version,
                   deleted_at = NULL,
                   updated_at = excluded.updated_at,
                   payload = excluded.payload`
            )
            .run(collection, entityId, version, now, now, json);
    }

    #deleteFromSqlite(collection: string, entityId: string, now: number, recordChangelog: boolean): void {
        if (this.#db === null) return;
        if (V1_TABLE_SET.has(collection)) {
            const existing = this.#db.db
                .prepare(`SELECT version FROM ${collection} WHERE id = ?`)
                .get(entityId) as { version: number } | undefined;
            if (existing) {
                this.#db.db.prepare(`DELETE FROM ${collection} WHERE id = ?`).run(entityId);
                if (recordChangelog) {
                    this.#db.recordChangelog(collection, entityId, 'delete', existing.version + 1, '{}', now, {
                        deletedAt: now
                    });
                }
            }
            return;
        }

        const existing = this.#db.db
            .prepare('SELECT version, created_at FROM domain_records WHERE collection = ? AND id = ?')
            .get(collection, entityId) as { version: number; created_at: number } | undefined;
        if (existing) {
            const nextVersion = existing.version + 1;
            this.#db.db
                .prepare(
                    'UPDATE domain_records SET deleted_at = ?, updated_at = ?, version = ? WHERE collection = ? AND id = ?'
                )
                .run(now, now, nextVersion, collection, entityId);
            if (recordChangelog) {
                this.#db.recordChangelog(collection, entityId, 'delete', nextVersion, '{}', now, {
                    deletedAt: now
                });
            }
        } else {
            // Tombstone insert so remote deletes for unseen entities are persisted cleanly.
            this.#db.db
                .prepare(
                    `INSERT INTO domain_records
                     (collection, id, version, schema_version, deleted_at, created_at, updated_at, payload)
                     VALUES (?, ?, 1, 1, ?, ?, ?, '{}')`
                )
                .run(collection, entityId, now, now, now);
        }
    }

    #saveConflict(conflict: SyncConflict): void {
        if (this.#db === null) {
            this.#memoryConflicts.set(conflict.id, conflict);
            return;
        }
        this.#db.db
            .prepare(
                `INSERT INTO sync_conflicts
                 (id, collection, entity_id, local_hlc, remote_hlc, local_payload, remote_payload, status, resolved_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
                conflict.id,
                conflict.collection,
                conflict.entityId,
                conflict.localHlc,
                conflict.remoteHlc,
                JSON.stringify(conflict.localPayload),
                JSON.stringify(conflict.remotePayload),
                conflict.status,
                conflict.resolvedAt
            );
    }

    #markOutboxSynced(seqs: readonly number[]): void {
        if (seqs.length === 0) return;
        if (this.#db === null) {
            const set = new Set(seqs);
            for (let i = 0; i < this.#memoryOutbox.length; i += 1) {
                const item = this.#memoryOutbox[i]!;
                if (set.has(item.seq)) {
                    this.#memoryOutbox[i] = { ...item, synced: true };
                }
            }
            return;
        }

        const stmt = this.#db.db.prepare('UPDATE sync_outbox SET synced = 1 WHERE seq = ?');
        this.#db.transaction(() => {
            for (const seq of seqs) stmt.run(seq);
        });
    }

    #getOrCreateMemoryCollection(collection: string): Map<string, MemoryRecord> {
        let map = this.#memoryStore.get(collection);
        if (!map) {
            map = new Map<string, MemoryRecord>();
            this.#memoryStore.set(collection, map);
        }
        return map;
    }
}
