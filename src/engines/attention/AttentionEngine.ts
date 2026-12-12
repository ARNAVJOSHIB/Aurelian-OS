// src/engines/attention/AttentionEngine.ts
// Attention protection engine (RFC-009 §3, MSS Principle 4, DS-001 §26).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import {
    AttentionEvents,
    AttentionMetricsQuery,
    CompleteFocusSessionCommand,
    CurrentFocusStateQuery,
    FocusSessionHistoryQuery,
    RecordInterruptionCommand,
    SetAttentionBudgetCommand,
    StartFocusSessionCommand
} from './types.ts';
import type { AttentionBudget, AttentionStores, FocusSession } from './types.ts';

const BUDGET_RECORD_ID = 'budget:default';
const SEVERITIES = ['low', 'medium', 'high'] as const;

export class AttentionEngine extends BaseEngine {
    readonly #sessions;
    readonly #budgets;

    constructor(stores: Partial<AttentionStores> = {}) {
        super('engine:attention', 'Attention Engine', '1.0.0');
        this.#sessions = this.ensureRepo(stores.sessions);
        this.#budgets = this.ensureRepo(stores.budgets);

        this.handleCommand(StartFocusSessionCommand, (cmd, raw) => this.#startSession(cmd, raw));
        this.handleCommand(RecordInterruptionCommand, (cmd, raw) => this.#recordInterruption(cmd, raw));
        this.handleCommand(CompleteFocusSessionCommand, (cmd, raw) => this.#completeSession(cmd, raw));
        this.handleCommand(SetAttentionBudgetCommand, (cmd, raw) => this.#setBudget(cmd, raw));

        this.handleQuery(CurrentFocusStateQuery, async () => {
            const { active } = await this.#loadState();
            return this.qOk({
                activeSession: active,
                isFocused: active !== null,
                interruptionCount: active?.interruptions.length ?? 0
            });
        });

        this.handleQuery(AttentionMetricsQuery, async () => {
            const { sessions, budget } = await this.#loadState();
            const completed = sessions.filter(s => s.status === 'completed');
            const totalDeepWorkMinutes = completed.reduce(
                (sum, s) => sum + Math.max(0, Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60000)),
                0
            );
            const totalInterruptions = sessions.reduce((sum, s) => sum + s.interruptions.length, 0);
            const cognitiveLoadIndex =
                sessions.length === 0 ? 0 : Math.min(1, Math.round((totalInterruptions / (sessions.length * 3)) * 100) / 100);
            return this.qOk({
                budget,
                completedSessions: completed.length,
                totalDeepWorkMinutes,
                totalInterruptions,
                cognitiveLoadIndex
            });
        });

        this.handleQuery(FocusSessionHistoryQuery, async () => {
            const { sessions } = await this.#loadState();
            return this.qOk({ sessions });
        });
    }

    async #loadState(): Promise<{ sessions: FocusSession[]; active: FocusSession | null; budget: AttentionBudget }> {
        const sessions = (await this.#sessions.getAll()).sort((a, b) => b.startedAt - a.startedAt);
        const active = sessions.find(s => s.status === 'active') ?? null;
        const budget = (await this.#budgets.getById(BUDGET_RECORD_ID)) ?? {
            id: BUDGET_RECORD_ID,
            maxConcurrentCommitments: 3,
            dailyDeepWorkTargetMinutes: 180,
            updatedAt: 0
        };
        return { sessions, active, budget };
    }

    async #requireActiveSession(raw: Record<string, unknown>): Promise<FocusSession | null> {
        const sessionId = this.reqStr(raw, 'sessionId');
        const session = await this.#sessions.getById(sessionId);
        return session && session.status === 'active' ? session : null;
    }

    async #startSession(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const label = this.reqStr(raw, 'label');
        const existing = (await this.#sessions.getAll()).find(s => s.status === 'active');
        if (existing) return this.fail(`Focus session "${existing.id}" is already active; complete it first.`);

        const targetMinutes =
            typeof raw['targetMinutes'] === 'number' && Number.isFinite(raw['targetMinutes']) && raw['targetMinutes'] > 0
                ? Math.round(raw['targetMinutes'])
                : 45;
        const now = Date.now();
        const missionId = this.optStr(raw, 'missionId');
        const session: FocusSession = {
            id: `focus-${randomUUID()}`,
            label,
            targetMinutes,
            mode: this.optStr(raw, 'mode') ?? 'Deep Work',
            status: 'active',
            startedAt: now,
            interruptions: [],
            ...(missionId ? { missionId } : {})
        };

        await this.#sessions.save(session);
        return this.ok(
            [
                this.makeEvent(
                    AttentionEvents.FocusSessionStarted,
                    { sessionId: session.id, label: session.label, targetMinutes },
                    command.metadata.correlationId,
                    now
                )
            ],
            session
        );
    }

    async #recordInterruption(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const session = await this.#requireActiveSession(raw);
        if (!session) return this.fail('Active focus session not found.');

        const severity = this.oneOf(raw['severity'], SEVERITIES, 'severity', 'medium');
        const now = Date.now();
        const interruption = {
            id: `intr-${randomUUID()}`,
            source: this.optStr(raw, 'source') ?? 'external',
            severity,
            timestamp: now
        } as const;

        const updated: FocusSession = { ...session, interruptions: [...session.interruptions, interruption] };
        await this.#sessions.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    AttentionEvents.InterruptionRecorded,
                    {
                        sessionId: updated.id,
                        source: interruption.source,
                        severity,
                        totalInterruptions: updated.interruptions.length
                    },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #completeSession(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const session = await this.#requireActiveSession(raw);
        if (!session) return this.fail('Active focus session not found.');

        const now = Date.now();
        const completedNaturally = raw['completedNaturally'] !== false;
        const note = this.optStr(raw, 'note');
        const updated: FocusSession = {
            ...session,
            status: completedNaturally ? 'completed' : 'aborted',
            endedAt: now,
            completedNaturally,
            ...(note ? { note } : {})
        };
        await this.#sessions.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    AttentionEvents.FocusSessionCompleted,
                    {
                        sessionId: updated.id,
                        completedNaturally,
                        interruptions: updated.interruptions.length,
                        durationMs: now - updated.startedAt
                    },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #setBudget(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const maxCommitments = Number(raw['maxConcurrentCommitments'] ?? 3);
        const targetMinutes = Number(raw['dailyDeepWorkTargetMinutes'] ?? 180);
        if (!Number.isInteger(maxCommitments) || maxCommitments < 1 || !Number.isFinite(targetMinutes) || targetMinutes < 15) {
            return this.fail('Invalid attention budget bounds.');
        }

        const now = Date.now();
        const budget: AttentionBudget = {
            id: BUDGET_RECORD_ID,
            maxConcurrentCommitments: maxCommitments,
            dailyDeepWorkTargetMinutes: Math.round(targetMinutes),
            updatedAt: now
        };
        await this.#budgets.save(budget);

        return this.ok(
            [this.makeEvent(AttentionEvents.AttentionBudgetUpdated, budget, command.metadata.correlationId, now)],
            budget
        );
    }
}
