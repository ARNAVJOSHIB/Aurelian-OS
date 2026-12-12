// src/engines/finance/FinanceEngine.ts
// Local financial sovereignty, burn rate, and runway tracking engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const RecordFinanceEntryCommand = 'RecordFinanceEntry';
export const SetReserveSnapshotCommand = 'SetReserveSnapshot';
export const FinanceOverviewQuery = 'FinanceOverviewQuery';

export const FinanceEvents = {
    FinanceEntryRecorded: 'FinanceEntryRecorded',
    ReserveSnapshotUpdated: 'ReserveSnapshotUpdated',
    RunwayAlertRaised: 'RunwayAlertRaised'
} as const;

export const FINANCE_ENTRY_KINDS = ['inflow', 'outflow'] as const;
export type FinanceEntryKind = (typeof FINANCE_ENTRY_KINDS)[number];

export interface FinanceEntry {
    id: string;
    kind: FinanceEntryKind;
    amount: number;
    category: string;
    description: string;
    month: string;
    recordedAt: number;
}

export interface ReserveSnapshot {
    id: string;
    liquidReserve: number;
    currency: string;
    note?: string;
    updatedAt: number;
    version: number;
}

export interface FinanceStores {
    entries: IRepository<FinanceEntry>;
    reserves: IRepository<ReserveSnapshot>;
}

const RESERVE_ID = 'reserve:current';
const r2 = (n: number): number => Math.round(n * 100) / 100;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;

export class FinanceEngine extends BaseEngine {
    readonly #entries;
    readonly #reserves;

    constructor(stores: Partial<FinanceStores> = {}) {
        super('engine:finance', 'Finance Engine', '1.0.0');
        this.#entries = this.ensureRepo(stores.entries);
        this.#reserves = this.ensureRepo(stores.reserves);

        this.handleCommand(RecordFinanceEntryCommand, (cmd, raw) => this.#recordEntry(cmd, raw));
        this.handleCommand(SetReserveSnapshotCommand, (cmd, raw) => this.#setReserve(cmd, raw));
        this.handleQuery(FinanceOverviewQuery, async () => this.qOk(await this.#computeOverview()));
    }

    async #computeOverview() {
        const [entries, reserve] = await Promise.all([this.#entries.getAll(), this.#reserves.getById(RESERVE_ID)]);
        entries.sort((a, b) => b.recordedAt - a.recordedAt);

        const totalInflow = r2(entries.filter(e => e.kind === 'inflow').reduce((s, e) => s + e.amount, 0));
        const totalOutflow = r2(entries.filter(e => e.kind === 'outflow').reduce((s, e) => s + e.amount, 0));
        const months = Math.max(1, new Set(entries.map(e => e.month)).size);
        const monthlyInflow = r2(totalInflow / months);
        const monthlyOutflow = r2(totalOutflow / months);
        const monthlyBurn = r2(Math.max(0, monthlyOutflow - monthlyInflow));
        const liquidReserve = reserve?.liquidReserve ?? 0;

        const runwayMonths = monthlyBurn > 0
            ? r2(liquidReserve / monthlyBurn)
            : liquidReserve > 0
                ? 120
                : 0;
        const runwayFactor = this.clamp01(runwayMonths / 12);
        const cashflowFactor = monthlyOutflow === 0
            ? (monthlyInflow > 0 ? 1 : 0)
            : this.clamp01(monthlyInflow / monthlyOutflow / 1.5);
        const sovereigntyIndex = entries.length === 0 && liquidReserve === 0
            ? 0
            : r3(this.clamp01(0.7 * runwayFactor + 0.3 * cashflowFactor));

        return {
            liquidReserve,
            currency: reserve?.currency ?? 'USD',
            totalInflow,
            totalOutflow,
            monthlyInflow,
            monthlyOutflow,
            monthlyBurn,
            runwayMonths,
            sovereigntyIndex,
            hasReserveSnapshot: reserve !== null,
            entryCount: entries.length,
            recentEntries: entries.slice(0, 20)
        };
    }

    async #recordEntry(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const kind = this.oneOf(raw['kind'] ?? raw['type'], FINANCE_ENTRY_KINDS, 'kind');
        const amount = raw['amount'];
        if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
            return this.fail('amount must be a positive finite number.');
        }

        const now = Date.now();
        const category = this.optStr(raw, 'category') ?? 'general';
        const entry: FinanceEntry = {
            id: `fin-${randomUUID()}`,
            kind,
            amount: r2(amount),
            category,
            description: this.optStr(raw, 'description') ?? category,
            month: this.optStr(raw, 'month') ?? new Date(now).toISOString().slice(0, 7),
            recordedAt: now
        };
        await this.#entries.save(entry);
        const overview = await this.#computeOverview();

        const events = [
            this.makeEvent(
                FinanceEvents.FinanceEntryRecorded,
                { entryId: entry.id, kind, amount: entry.amount, monthlyBurn: overview.monthlyBurn, runwayMonths: overview.runwayMonths },
                command.metadata.correlationId,
                now
            )
        ];
        if (overview.hasReserveSnapshot && overview.runwayMonths < 3) {
            events.push(
                this.makeEvent(
                    FinanceEvents.RunwayAlertRaised,
                    { runwayMonths: overview.runwayMonths, monthlyBurn: overview.monthlyBurn, liquidReserve: overview.liquidReserve },
                    command.metadata.correlationId,
                    now
                )
            );
        }
        return this.ok(events, entry);
    }

    async #setReserve(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const liquidReserve = raw['liquidReserve'];
        if (typeof liquidReserve !== 'number' || !Number.isFinite(liquidReserve) || liquidReserve < 0) {
            return this.fail('liquidReserve must be a non-negative finite number.');
        }

        const existing = await this.#reserves.getById(RESERVE_ID);
        const now = Date.now();
        const note = this.optStr(raw, 'note');
        const snapshot: ReserveSnapshot = {
            id: RESERVE_ID,
            liquidReserve: r2(liquidReserve),
            currency: this.optStr(raw, 'currency') ?? existing?.currency ?? 'USD',
            updatedAt: now,
            version: (existing?.version ?? 0) + 1,
            ...(note ? { note } : {})
        };
        await this.#reserves.save(snapshot);
        const overview = await this.#computeOverview();

        const events = [
            this.makeEvent(
                FinanceEvents.ReserveSnapshotUpdated,
                { liquidReserve: snapshot.liquidReserve, runwayMonths: overview.runwayMonths, sovereigntyIndex: overview.sovereigntyIndex },
                command.metadata.correlationId,
                now
            )
        ];
        if (overview.runwayMonths < 3) {
            events.push(
                this.makeEvent(
                    FinanceEvents.RunwayAlertRaised,
                    { runwayMonths: overview.runwayMonths, monthlyBurn: overview.monthlyBurn, liquidReserve: overview.liquidReserve },
                    command.metadata.correlationId,
                    now
                )
            );
        }
        return this.ok(events, { snapshot, overview });
    }
}
