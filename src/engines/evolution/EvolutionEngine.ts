// src/engines/evolution/EvolutionEngine.ts
// Self-experimentation, habit adherence, and cognitive adaptation engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const CreateExperimentCommand = 'CreateExperiment';
export const LogExperimentResultCommand = 'LogExperimentResult';
export const RecordHabitTickCommand = 'RecordHabitTick';
export const EvolutionSummaryQuery = 'EvolutionSummaryQuery';

export const EvolutionEvents = {
    ExperimentCreated: 'ExperimentCreated',
    ExperimentEvaluated: 'ExperimentEvaluated',
    HabitTickRecorded: 'HabitTickRecorded'
} as const;

export const EXPERIMENT_VERDICTS = ['adopt', 'discard', 'iterate'] as const;
export type ExperimentVerdict = (typeof EXPERIMENT_VERDICTS)[number];

export interface ExperimentObservation {
    outcomeScore: number;
    observedValue?: number;
    note?: string;
    recordedAt: number;
}

export interface SelfExperiment {
    id: string;
    hypothesis: string;
    intervention: string;
    metricName: string;
    baselineValue: number;
    targetDays: number;
    status: 'active' | 'validated' | 'refuted' | 'inconclusive';
    observations: ExperimentObservation[];
    verdict?: ExperimentVerdict;
    confidence: number;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface HabitTick {
    dateKey: string;
    completed: boolean;
    note?: string;
    timestamp: number;
}

export interface HabitRecord {
    id: string;
    name: string;
    ticks: HabitTick[];
    totalTicks: number;
    completedTicks: number;
    currentStreak: number;
    bestStreak: number;
    adherenceRate: number;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface EvolutionStores {
    experiments: IRepository<SelfExperiment>;
    habits: IRepository<HabitRecord>;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

export class EvolutionEngine extends BaseEngine {
    readonly #experiments;
    readonly #habits;

    constructor(stores: Partial<EvolutionStores> = {}) {
        super('engine:evolution', 'Evolution Engine', '1.0.0');
        this.#experiments = this.ensureRepo(stores.experiments);
        this.#habits = this.ensureRepo(stores.habits);

        this.handleCommand(CreateExperimentCommand, (cmd, raw) => this.#createExperiment(cmd, raw));
        this.handleCommand(LogExperimentResultCommand, (cmd, raw) => this.#logResult(cmd, raw));
        this.handleCommand(RecordHabitTickCommand, (cmd, raw) => this.#recordHabit(cmd, raw));
        this.handleQuery(EvolutionSummaryQuery, () => this.#summary());
    }

    async #createExperiment(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const hypothesis = this.reqStr(raw, 'hypothesis');
        const intervention = this.reqStr(raw, 'intervention');
        const baselineRaw = raw['baselineValue'];
        const baselineValue = typeof baselineRaw === 'number' && Number.isFinite(baselineRaw) ? baselineRaw : 0;
        const targetRaw = raw['targetDays'];
        const targetDays = typeof targetRaw === 'number' && Number.isInteger(targetRaw) && targetRaw > 0 ? targetRaw : 14;
        const now = Date.now();

        const exp: SelfExperiment = {
            id: `exp-${randomUUID()}`,
            hypothesis,
            intervention,
            metricName: this.optStr(raw, 'metricName') ?? 'agency_delta',
            baselineValue,
            targetDays,
            status: 'active',
            observations: [],
            confidence: 0,
            createdAt: now,
            updatedAt: now,
            version: 1
        };
        await this.#experiments.save(exp);

        return this.ok(
            [
                this.makeEvent(
                    EvolutionEvents.ExperimentCreated,
                    { experimentId: exp.id, hypothesis: exp.hypothesis, targetDays },
                    command.metadata.correlationId,
                    now
                )
            ],
            exp
        );
    }

    async #logResult(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const experimentId = this.reqStr(raw, 'experimentId');
        const scoreRaw = raw['outcomeScore'];
        if (typeof scoreRaw !== 'number' || !Number.isFinite(scoreRaw)) {
            return this.fail('outcomeScore must be a finite number.');
        }
        const exp = await this.#experiments.getById(experimentId);
        if (!exp) return this.fail(`Experiment "${experimentId}" not found.`);

        const outcomeScore = this.clamp01(scoreRaw);
        const now = Date.now();
        const note = this.optStr(raw, 'note');
        const observedValue = typeof raw['observedValue'] === 'number' && Number.isFinite(raw['observedValue'])
            ? raw['observedValue']
            : undefined;

        const observations: ExperimentObservation[] = [
            ...exp.observations,
            {
                outcomeScore,
                recordedAt: now,
                ...(observedValue !== undefined ? { observedValue } : {}),
                ...(note ? { note } : {})
            }
        ];
        const avgScore = observations.reduce((sum, o) => sum + o.outcomeScore, 0) / observations.length;
        const confidence = r3(Math.min(0.98, 0.25 + 0.15 * observations.length + 0.4 * Math.abs(avgScore - 0.5)));
        const explicitVerdict = raw['verdict'] !== undefined
            ? this.oneOf(raw['verdict'], EXPERIMENT_VERDICTS, 'verdict')
            : undefined;
        const verdict: ExperimentVerdict = explicitVerdict ?? (avgScore >= 0.7 ? 'adopt' : avgScore <= 0.35 ? 'discard' : 'iterate');
        const conclude = raw['conclude'] === true || observations.length >= 3;
        const status: SelfExperiment['status'] = !conclude
            ? 'active'
            : verdict === 'adopt'
                ? 'validated'
                : verdict === 'discard'
                    ? 'refuted'
                    : 'inconclusive';

        const updated: SelfExperiment = { ...exp, observations, verdict, status, confidence, updatedAt: now, version: exp.version + 1 };
        await this.#experiments.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    EvolutionEvents.ExperimentEvaluated,
                    { experimentId: updated.id, outcomeScore, averageScore: r3(avgScore), verdict, status, confidence },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #recordHabit(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const name = this.reqStr(raw, 'name');
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const id = this.optStr(raw, 'habitId') ?? (slug ? `habit:${slug}` : `habit-${randomUUID()}`);
        const now = Date.now();
        const explicitDate = this.optStr(raw, 'dateKey');
        const dateKey = explicitDate ?? new Date(now).toISOString().slice(0, 10);
        const completed = typeof raw['completed'] === 'boolean' ? raw['completed'] : true;
        const note = this.optStr(raw, 'note');
        const tick: HabitTick = { dateKey, completed, timestamp: now, ...(note ? { note } : {}) };

        const existing = await this.#habits.getById(id);
        const prevTicks = existing?.ticks ?? [];
        const replaceIdx = explicitDate ? prevTicks.findIndex(t => t.dateKey === explicitDate) : -1;
        const ticks = replaceIdx >= 0 ? prevTicks.map((t, i) => (i === replaceIdx ? tick : t)) : [...prevTicks, tick];

        let run = 0;
        let bestStreak = 0;
        for (const t of ticks) {
            run = t.completed ? run + 1 : 0;
            if (run > bestStreak) bestStreak = run;
        }
        const completedTicks = ticks.filter(t => t.completed).length;
        const adherenceRate = ticks.length === 0 ? 0 : r3(completedTicks / ticks.length);

        const habit: HabitRecord = {
            id,
            name,
            ticks,
            totalTicks: ticks.length,
            completedTicks,
            currentStreak: run,
            bestStreak,
            adherenceRate,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            version: (existing?.version ?? 0) + 1
        };
        await this.#habits.save(habit);

        return this.ok(
            [
                this.makeEvent(
                    EvolutionEvents.HabitTickRecorded,
                    { habitId: habit.id, name: habit.name, completed, currentStreak: run, adherenceRate },
                    command.metadata.correlationId,
                    now
                )
            ],
            habit
        );
    }

    async #summary() {
        const [experiments, habits] = await Promise.all([this.#experiments.getAll(), this.#habits.getAll()]);
        experiments.sort((a, b) => b.updatedAt - a.updatedAt);
        habits.sort((a, b) => b.updatedAt - a.updatedAt);

        const activeExperiments = experiments.filter(e => e.status === 'active').length;
        const validatedExperiments = experiments.filter(e => e.status === 'validated').length;
        const refutedExperiments = experiments.filter(e => e.status === 'refuted').length;
        const averageHabitAdherence = habits.length === 0
            ? 0
            : r3(habits.reduce((sum, h) => sum + h.adherenceRate, 0) / habits.length);
        const expScore = experiments.length === 0
            ? 0
            : experiments.reduce((sum, e) => sum + (e.status === 'validated' ? 1 : e.confidence), 0) / experiments.length;
        const parts = [...(experiments.length > 0 ? [expScore] : []), ...(habits.length > 0 ? [averageHabitAdherence] : [])];
        const adaptabilityScore = parts.length === 0 ? 0 : r3(this.clamp01(parts.reduce((s, p) => s + p, 0) / parts.length));

        return this.qOk({
            experiments,
            habits,
            activeExperiments,
            validatedExperiments,
            refutedExperiments,
            averageHabitAdherence,
            adaptabilityScore
        });
    }
}
