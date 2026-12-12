// src/engines/decision/DecisionEngine.ts
// First-class Decision Engine (RFC-009 §2, ADR-003, INV-002).
// Enforces explicit alternatives (>=2) and rationale before commitment.

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import {
    CommitDecisionCommand,
    CreateDecisionCommand,
    DecisionEvents,
    GetDecisionQuery,
    ListDecisionsQuery,
    PendingDecisionsQuery,
    REVERSIBILITY_LEVELS,
    ReviewDecisionOutcomeCommand
} from './types.ts';
import type { Decision, DecisionAlternative, DecisionStores } from './types.ts';

export class DecisionEngine extends BaseEngine {
    readonly #decisions;

    constructor(stores: Partial<DecisionStores> = {}) {
        super('engine:decision', 'Decision Engine', '1.0.0');
        this.#decisions = this.ensureRepo(stores.decisions);

        this.handleCommand(CreateDecisionCommand, (cmd, raw) => this.#createDecision(cmd, raw));
        this.handleCommand(CommitDecisionCommand, (cmd, raw) => this.#commitDecision(cmd, raw));
        this.handleCommand(ReviewDecisionOutcomeCommand, (cmd, raw) => this.#reviewOutcome(cmd, raw));

        this.handleQuery(ListDecisionsQuery, async () =>
            this.qOk({ decisions: await this.#listSorted() })
        );
        this.handleQuery(PendingDecisionsQuery, async () =>
            this.qOk({ decisions: (await this.#listSorted()).filter(d => d.status === 'under_review') })
        );
        this.handleQuery(GetDecisionQuery, async (_q, raw) => {
            const id = this.reqStr(raw, 'id');
            const found = await this.#decisions.getById(id);
            return found ? this.qOk(found) : this.qFail(`Decision "${id}" not found.`);
        });
    }

    async #listSorted(): Promise<Decision[]> {
        return (await this.#decisions.getAll()).sort((a, b) => b.updatedAt - a.updatedAt);
    }

    async #createDecision(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const prompt = this.reqStr(raw, 'prompt');
        if (!Array.isArray(raw['alternatives']) || raw['alternatives'].length < 2) {
            return this.fail('ADR-003 requires at least 2 explicit alternatives before decision creation.');
        }

        const alternatives: DecisionAlternative[] = [];
        for (let i = 0; i < raw['alternatives'].length; i++) {
            const item = raw['alternatives'][i] as Record<string, unknown> | null;
            if (!item || typeof item['title'] !== 'string' || !item['title'].trim()) {
                return this.fail(`Alternative at index ${i} must declare a non-empty title.`);
            }
            alternatives.push({
                id: this.optStr(item, 'id') ?? `alt-${i + 1}`,
                title: item['title'].trim(),
                pros: this.trimTags(item['pros']),
                cons: this.trimTags(item['cons']),
                risk: this.optStr(item, 'risk') ?? 'unspecified'
            });
        }

        const reversibility = this.oneOf(raw['reversibility'], REVERSIBILITY_LEVELS, 'reversibility', 'reversible');
        const now = Date.now();
        const missionId = this.optStr(raw, 'missionId');
        const decision: Decision = {
            id: `dec-${randomUUID()}`,
            prompt,
            alternatives,
            reversibility,
            evidenceIds: this.trimTags(raw['evidenceIds']),
            confidence: this.clamp01(raw['confidence'], 0.5),
            status: 'under_review',
            createdAt: now,
            updatedAt: now,
            version: 1,
            ...(missionId ? { missionId } : {})
        };

        await this.#decisions.save(decision);
        return this.ok(
            [
                this.makeEvent(
                    DecisionEvents.DecisionCreated,
                    { decisionId: decision.id, prompt: decision.prompt, alternatives: alternatives.length },
                    command.metadata.correlationId,
                    now
                )
            ],
            decision
        );
    }

    async #commitDecision(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const decisionId = this.reqStr(raw, 'decisionId');
        const chosenAlternativeId = this.reqStr(raw, 'chosenAlternativeId');
        const rationale = this.reqStr(raw, 'rationale', 'INV-002 requires explicit rationale to commit a decision.');

        const existing = await this.#decisions.getById(decisionId);
        if (!existing) return this.fail(`Decision "${decisionId}" not found.`);
        if (!existing.alternatives.some(a => a.id === chosenAlternativeId)) {
            return this.fail(`Alternative "${chosenAlternativeId}" does not exist on decision.`);
        }

        const now = Date.now();
        const updated: Decision = {
            ...existing,
            chosenAlternativeId,
            rationale,
            confidence: this.clamp01(raw['confidence'], existing.confidence),
            status: 'decided',
            updatedAt: now,
            version: existing.version + 1
        };

        await this.#decisions.save(updated);
        return this.ok(
            [
                this.makeEvent(
                    DecisionEvents.DecisionCommitted,
                    { decisionId: updated.id, chosenAlternativeId: updated.chosenAlternativeId, rationale: updated.rationale },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #reviewOutcome(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const decisionId = this.reqStr(raw, 'decisionId');
        const actualOutcome = this.reqStr(raw, 'actualOutcome');
        const existing = await this.#decisions.getById(decisionId);
        if (!existing) return this.fail(`Decision "${decisionId}" not found.`);
        if (existing.status === 'under_review') return this.fail('Cannot review an uncommitted decision.');

        const now = Date.now();
        const qualityScore = this.clamp01(raw['qualityScore'], 0.7);
        const updated: Decision = {
            ...existing,
            actualOutcome,
            qualityScore,
            lessons: this.trimTags(raw['lessons']),
            status: 'reviewed',
            updatedAt: now,
            version: existing.version + 1
        };

        await this.#decisions.save(updated);
        return this.ok(
            [
                this.makeEvent(
                    DecisionEvents.DecisionReviewed,
                    { decisionId: updated.id, qualityScore },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }
}
