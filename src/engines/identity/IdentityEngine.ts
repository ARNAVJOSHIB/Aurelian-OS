// src/engines/identity/IdentityEngine.ts
// Core values, non-negotiable principles, and action alignment scoring engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const DefineCoreValueCommand = 'DefineCoreValue';
export const CheckValueAlignmentCommand = 'CheckValueAlignment';
export const IdentityCharterQuery = 'IdentityCharterQuery';

export const IdentityEvents = {
    CoreValueDefined: 'CoreValueDefined',
    AlignmentChecked: 'AlignmentChecked'
} as const;

export interface CoreValue {
    id: string;
    name: string;
    principle: string;
    identityStatement?: string;
    nonNegotiable: boolean;
    weight: number;
    alignedKeywords: string[];
    conflictKeywords: string[];
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface AlignmentCheck {
    id: string;
    actionTitle: string;
    alignmentScore: number;
    verdict: 'aligned' | 'tension' | 'misaligned' | 'unanchored';
    matchedValues: string[];
    conflictingValues: string[];
    violatedNonNegotiables: string[];
    checkedAt: number;
}

export interface IdentityStores {
    values: IRepository<CoreValue>;
    checks: IRepository<AlignmentCheck>;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const STOPWORDS = new Set(['with', 'that', 'this', 'from', 'into', 'have', 'your', 'over', 'only', 'must', 'never', 'always', 'when']);

function deriveKeywords(value: CoreValue): string[] {
    if (value.alignedKeywords.length > 0) return value.alignedKeywords.map(k => k.toLowerCase());
    return `${value.name} ${value.principle}`
        .toLowerCase()
        .split(/[^a-z0-9_-]+/)
        .filter(tok => tok.length >= 4 && !STOPWORDS.has(tok));
}

export class IdentityEngine extends BaseEngine {
    readonly #values;
    readonly #checks;

    constructor(stores: Partial<IdentityStores> = {}) {
        super('engine:identity', 'Identity Engine', '1.0.0');
        this.#values = this.ensureRepo(stores.values);
        this.#checks = this.ensureRepo(stores.checks);

        this.handleCommand(DefineCoreValueCommand, (cmd, raw) => this.#defineValue(cmd, raw));
        this.handleCommand(CheckValueAlignmentCommand, (cmd, raw) => this.#checkAlignment(cmd, raw));
        this.handleQuery(IdentityCharterQuery, () => this.#getCharter());
    }

    async #defineValue(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const name = this.reqStr(raw, 'name');
        const principle = this.reqStr(raw, 'principle');
        const id = this.optStr(raw, 'id') ?? `val-${randomUUID()}`;
        const existing = await this.#values.getById(id);
        const now = Date.now();
        const identityStatement = this.optStr(raw, 'identityStatement') ?? existing?.identityStatement;

        const value: CoreValue = {
            id,
            name,
            principle,
            nonNegotiable: typeof raw['nonNegotiable'] === 'boolean' ? raw['nonNegotiable'] : (existing?.nonNegotiable ?? false),
            weight: r3(this.clamp01(raw['weight'], existing?.weight ?? 0.8)),
            alignedKeywords: raw['alignedKeywords'] !== undefined ? this.trimTags(raw['alignedKeywords']) : (existing?.alignedKeywords ?? []),
            conflictKeywords: raw['conflictKeywords'] !== undefined ? this.trimTags(raw['conflictKeywords']) : (existing?.conflictKeywords ?? []),
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            version: (existing?.version ?? 0) + 1,
            ...(identityStatement ? { identityStatement } : {})
        };
        await this.#values.save(value);

        return this.ok(
            [
                this.makeEvent(
                    IdentityEvents.CoreValueDefined,
                    { valueId: value.id, name: value.name, nonNegotiable: value.nonNegotiable, weight: value.weight },
                    command.metadata.correlationId,
                    now
                )
            ],
            value
        );
    }

    async #checkAlignment(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const actionTitle = this.optStr(raw, 'actionTitle') ?? this.optStr(raw, 'action');
        if (!actionTitle) return this.fail('actionTitle must be a non-empty string.');

        const rationale = this.optStr(raw, 'rationale') ?? '';
        const tags = this.trimTags(raw['tags']);
        const text = `${actionTitle} ${rationale} ${tags.join(' ')}`.toLowerCase();

        const values = (await this.#values.getAll()).sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
        const matchedValues: string[] = [];
        const conflictingValues: string[] = [];
        const violatedNonNegotiables: string[] = [];

        let alignmentScore = 0.5;
        let verdict: AlignmentCheck['verdict'] = 'unanchored';

        if (values.length > 0) {
            let weightedSum = 0;
            let totalWeight = 0;
            for (const v of values) {
                const posHits = deriveKeywords(v).filter(k => text.includes(k)).length;
                const negHits = v.conflictKeywords.map(k => k.toLowerCase()).filter(k => text.includes(k)).length;
                const w = Math.max(0.1, v.weight);
                let score = 0.5;
                if (negHits > 0) {
                    score = Math.max(0, 0.5 - 0.35 * negHits);
                    conflictingValues.push(v.name);
                    if (v.nonNegotiable) violatedNonNegotiables.push(v.name);
                } else if (posHits > 0) {
                    score = Math.min(1, 0.65 + 0.15 * posHits);
                    matchedValues.push(v.name);
                }
                weightedSum += score * w;
                totalWeight += w;
            }
            alignmentScore = r3(this.clamp01(weightedSum / totalWeight));
            if (violatedNonNegotiables.length > 0) alignmentScore = Math.min(alignmentScore, 0.35);
            verdict = alignmentScore >= 0.7 ? 'aligned' : alignmentScore >= 0.45 ? 'tension' : 'misaligned';
        }

        const now = Date.now();
        const check: AlignmentCheck = {
            id: `align-${randomUUID()}`,
            actionTitle,
            alignmentScore,
            verdict,
            matchedValues,
            conflictingValues,
            violatedNonNegotiables,
            checkedAt: now
        };
        await this.#checks.save(check);

        return this.ok(
            [
                this.makeEvent(
                    IdentityEvents.AlignmentChecked,
                    { checkId: check.id, actionTitle, alignmentScore, verdict, violatedNonNegotiables },
                    command.metadata.correlationId,
                    now
                )
            ],
            check
        );
    }

    async #getCharter() {
        const [values, checks] = await Promise.all([this.#values.getAll(), this.#checks.getAll()]);
        values.sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
        checks.sort((a, b) => b.checkedAt - a.checkedAt);
        return this.qOk({
            values,
            nonNegotiableCount: values.filter(v => v.nonNegotiable).length,
            recentChecks: checks.slice(0, 15),
            averageAlignment: checks.length === 0 ? 0 : r3(checks.reduce((s, c) => s + c.alignmentScore, 0) / checks.length)
        });
    }
}
