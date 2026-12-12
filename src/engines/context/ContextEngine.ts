// src/engines/context/ContextEngine.ts
// Cognitive State & Session Context Engine (RFC-001 §5, RFC-009 §4).

import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import {
    ContextEvents,
    CurrentCognitiveContextQuery,
    OPERATING_MODES,
    PushWorkingMemoryCommand,
    SetActiveFocusCommand,
    SetOperatingModeCommand,
    WorkingMemorySnapshotQuery
} from './types.ts';
import type { CognitiveContextRecord, ContextStores } from './types.ts';

const ACTIVE_CONTEXT_ID = 'context:active';

export class ContextEngine extends BaseEngine {
    readonly #contexts;

    constructor(stores: Partial<ContextStores> = {}) {
        super('engine:context', 'Context Engine', '1.0.0');
        this.#contexts = this.ensureRepo(stores.contexts);

        this.handleCommand(SetOperatingModeCommand, (cmd, raw) => this.#setMode(cmd, raw));
        this.handleCommand(SetActiveFocusCommand, (cmd, raw) => this.#setFocus(cmd, raw));
        this.handleCommand(PushWorkingMemoryCommand, (cmd, raw) => this.#pushMemory(cmd, raw));

        this.handleQuery(CurrentCognitiveContextQuery, async () =>
            this.qOk(await this.#loadPrunedContext())
        );
        this.handleQuery(WorkingMemorySnapshotQuery, async () =>
            this.qOk({ entries: Object.values((await this.#loadPrunedContext()).workingMemory) })
        );
    }

    async #loadPrunedContext(): Promise<CognitiveContextRecord> {
        const stored = await this.#contexts.getById(ACTIVE_CONTEXT_ID);
        const now = Date.now();
        const base: CognitiveContextRecord = stored ?? {
            id: ACTIVE_CONTEXT_ID,
            operatingMode: 'Normal',
            activeFocus: null,
            workingMemory: {},
            updatedAt: now
        };
        const activeMemory: CognitiveContextRecord['workingMemory'] = {};
        for (const [k, entry] of Object.entries(base.workingMemory)) {
            if (entry.expiresAt === undefined || entry.expiresAt > now) {
                activeMemory[k] = entry;
            }
        }
        return { ...base, workingMemory: activeMemory };
    }

    async #setMode(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const mode = this.oneOf(raw['mode'], OPERATING_MODES, 'operating mode');
        const current = await this.#loadPrunedContext();
        const now = Date.now();
        const updated: CognitiveContextRecord = { ...current, operatingMode: mode, updatedAt: now };
        await this.#contexts.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    ContextEvents.OperatingModeChanged,
                    { previousMode: current.operatingMode, mode, reason: raw['reason'] },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #setFocus(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const focusLabel =
            raw['focusLabel'] === null
                ? null
                : this.reqStr(raw, 'focusLabel', 'SetActiveFocus requires a non-empty focusLabel or null to clear.');

        const current = await this.#loadPrunedContext();
        const now = Date.now();
        const updated: CognitiveContextRecord = { ...current, activeFocus: focusLabel, updatedAt: now };

        const missionId = this.optStr(raw, 'missionId');
        if (missionId) updated.activeMissionId = missionId;
        else if (raw['missionId'] === null) delete updated.activeMissionId;

        const projectId = this.optStr(raw, 'projectId');
        if (projectId) updated.activeProjectId = projectId;
        else if (raw['projectId'] === null) delete updated.activeProjectId;

        await this.#contexts.save(updated);
        return this.ok(
            [
                this.makeEvent(
                    ContextEvents.CognitiveContextUpdated,
                    {
                        activeFocus: updated.activeFocus,
                        activeMissionId: updated.activeMissionId,
                        operatingMode: updated.operatingMode
                    },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #pushMemory(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const key = this.reqStr(raw, 'key');
        const current = await this.#loadPrunedContext();
        const now = Date.now();
        const ttlMs = typeof raw['ttlMs'] === 'number' && Number.isFinite(raw['ttlMs']) && raw['ttlMs'] > 0
            ? raw['ttlMs']
            : undefined;

        const entry: CognitiveContextRecord['workingMemory'][string] = {
            key,
            value: raw['value'],
            updatedAt: now,
            ...(ttlMs !== undefined ? { expiresAt: now + ttlMs } : {})
        };

        const updated: CognitiveContextRecord = {
            ...current,
            workingMemory: { ...current.workingMemory, [key]: entry },
            updatedAt: now
        };
        await this.#contexts.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    ContextEvents.WorkingMemoryUpdated,
                    { key, expiresAt: entry.expiresAt },
                    command.metadata.correlationId,
                    now
                )
            ],
            entry
        );
    }
}
