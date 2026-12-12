// src/engines/rules/RulesEngine.ts
// Personal operating heuristics and deterministic rule evaluation engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const UpsertOperatingRuleCommand = 'UpsertOperatingRule';
export const EvaluateOperatingRulesCommand = 'EvaluateOperatingRules';
export const ListOperatingRulesQuery = 'ListOperatingRulesQuery';

export const RulesEvents = {
    OperatingRuleUpserted: 'OperatingRuleUpserted',
    OperatingRulesEvaluated: 'OperatingRulesEvaluated'
} as const;

export const RULE_OPERATORS = ['lt', 'lte', 'gt', 'gte', 'eq', 'neq', 'includes'] as const;
export type RuleOperator = (typeof RULE_OPERATORS)[number];

export interface OperatingRule {
    id: string;
    name: string;
    field: string;
    operator: RuleOperator;
    threshold: number | string | boolean;
    actionGuidance: string;
    priority: number;
    enabled: boolean;
    tags: string[];
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface RulesStores {
    rules: IRepository<OperatingRule>;
}

const NUMERIC_OPS = new Set<RuleOperator>(['lt', 'lte', 'gt', 'gte']);

function resolveSignal(signals: Record<string, unknown>, field: string): unknown {
    if (Object.hasOwn(signals, field)) return signals[field];
    let cur: unknown = signals;
    for (const part of field.split('.')) {
        if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
        cur = (cur as Record<string, unknown>)[part];
    }
    return cur;
}

function matchesRule(actual: unknown, operator: RuleOperator, threshold: number | string | boolean): boolean {
    if (actual === undefined) return false;
    switch (operator) {
        case 'lt': return typeof actual === 'number' && typeof threshold === 'number' && actual < threshold;
        case 'lte': return typeof actual === 'number' && typeof threshold === 'number' && actual <= threshold;
        case 'gt': return typeof actual === 'number' && typeof threshold === 'number' && actual > threshold;
        case 'gte': return typeof actual === 'number' && typeof threshold === 'number' && actual >= threshold;
        case 'eq': return actual === threshold;
        case 'neq': return actual !== threshold;
        case 'includes':
            return (Array.isArray(actual) && actual.includes(threshold)) ||
                (typeof actual === 'string' && typeof threshold === 'string' && actual.includes(threshold));
    }
}

export class RulesEngine extends BaseEngine {
    readonly #rules;

    constructor(stores: Partial<RulesStores> = {}) {
        super('engine:rules', 'Rules Engine', '1.0.0');
        this.#rules = this.ensureRepo(stores.rules);

        this.handleCommand(UpsertOperatingRuleCommand, (cmd, raw) => this.#upsertRule(cmd, raw));
        this.handleCommand(EvaluateOperatingRulesCommand, (cmd, raw) => this.#evaluate(cmd, raw));
        this.handleQuery(ListOperatingRulesQuery, (_q, raw) => this.#listRules(raw));
    }

    async #upsertRule(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const name = this.reqStr(raw, 'name');
        const field = this.reqStr(raw, 'field');
        const operator = this.oneOf(raw['operator'], RULE_OPERATORS, 'operator');
        const actionGuidance = this.reqStr(raw, 'actionGuidance');

        const threshold = raw['threshold'];
        if (
            (typeof threshold !== 'number' || !Number.isFinite(threshold)) &&
            typeof threshold !== 'string' &&
            typeof threshold !== 'boolean'
        ) {
            return this.fail('threshold must be a finite number, string, or boolean.');
        }
        if (NUMERIC_OPS.has(operator) && typeof threshold !== 'number') {
            return this.fail(`Operator "${operator}" requires a numeric threshold.`);
        }

        const priority = typeof raw['priority'] === 'number' && Number.isFinite(raw['priority']) ? Math.round(raw['priority']) : 1;
        const id = this.optStr(raw, 'id') ?? `rule-${randomUUID()}`;
        const existing = await this.#rules.getById(id);
        const now = Date.now();

        const rule: OperatingRule = {
            id,
            name,
            field,
            operator,
            threshold,
            actionGuidance,
            priority,
            enabled: typeof raw['enabled'] === 'boolean' ? raw['enabled'] : (existing?.enabled ?? true),
            tags: raw['tags'] !== undefined ? this.trimTags(raw['tags']) : (existing?.tags ?? []),
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            version: (existing?.version ?? 0) + 1
        };
        await this.#rules.save(rule);

        return this.ok(
            [
                this.makeEvent(
                    RulesEvents.OperatingRuleUpserted,
                    { ruleId: rule.id, name: rule.name, field, operator, threshold, enabled: rule.enabled },
                    command.metadata.correlationId,
                    now
                )
            ],
            rule
        );
    }

    async #evaluate(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const signalsRaw = raw['signals'];
        if (signalsRaw === null || typeof signalsRaw !== 'object' || Array.isArray(signalsRaw)) {
            return this.fail('EvaluateOperatingRules requires a signals object.');
        }
        const signals = signalsRaw as Record<string, unknown>;
        const rules = (await this.#rules.getAll())
            .filter(r => r.enabled)
            .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));

        const matchedRules = [];
        for (const r of rules) {
            const actualValue = resolveSignal(signals, r.field);
            if (matchesRule(actualValue, r.operator, r.threshold)) {
                matchedRules.push({
                    ruleId: r.id,
                    name: r.name,
                    field: r.field,
                    actualValue,
                    operator: r.operator,
                    threshold: r.threshold,
                    actionGuidance: r.actionGuidance,
                    priority: r.priority
                });
            }
        }

        const now = Date.now();
        const result = {
            evaluatedCount: rules.length,
            matchedCount: matchedRules.length,
            matchedRules,
            guidance: matchedRules.map(m => m.actionGuidance)
        };
        return this.ok(
            [
                this.makeEvent(
                    RulesEvents.OperatingRulesEvaluated,
                    { evaluatedCount: rules.length, matchedCount: matchedRules.length, ruleIds: matchedRules.map(m => m.ruleId) },
                    command.metadata.correlationId,
                    now
                )
            ],
            result
        );
    }

    async #listRules(raw: Record<string, unknown>) {
        const all = (await this.#rules.getAll()).sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
        const enabledOnly = raw['enabledOnly'] === true;
        return this.qOk({
            rules: enabledOnly ? all.filter(r => r.enabled) : all,
            totalRules: all.length,
            enabledRules: all.filter(r => r.enabled).length
        });
    }
}
