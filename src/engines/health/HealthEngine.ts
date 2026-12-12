// src/engines/health/HealthEngine.ts
// Biometric tracking, recovery capacity, and burnout risk assessment engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const LogHealthMetricCommand = 'LogHealthMetric';
export const LogRecoveryCheckCommand = 'LogRecoveryCheck';
export const HealthStatusQuery = 'HealthStatusQuery';

export const HealthEvents = {
    HealthMetricLogged: 'HealthMetricLogged',
    RecoveryChecked: 'RecoveryChecked',
    RecoveryAlertRaised: 'RecoveryAlertRaised'
} as const;

export const HEALTH_METRIC_TYPES = ['sleep_hours', 'energy', 'movement_minutes', 'hrv', 'resting_hr', 'stress'] as const;
export type HealthMetricType = (typeof HEALTH_METRIC_TYPES)[number];

const DEFAULT_UNITS: Record<HealthMetricType, string> = {
    sleep_hours: 'hours',
    energy: 'score',
    movement_minutes: 'minutes',
    hrv: 'ms',
    resting_hr: 'bpm',
    stress: 'score'
};

export interface HealthMetric {
    id: string;
    metricType: HealthMetricType;
    value: number;
    unit: string;
    note?: string;
    recordedAt: number;
}

export interface RecoveryCheck {
    id: string;
    sleepQuality: number;
    energyLevel: number;
    stressLoad: number;
    recoveryCapacity: number;
    burnoutRisk: number;
    note?: string;
    recordedAt: number;
}

export interface HealthStores {
    metrics: IRepository<HealthMetric>;
    checks: IRepository<RecoveryCheck>;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const normScore = (v: number): number => (v > 1 && v <= 10 ? v / 10 : Math.min(1, Math.max(0, v)));

export class HealthEngine extends BaseEngine {
    readonly #metrics;
    readonly #checks;

    constructor(stores: Partial<HealthStores> = {}) {
        super('engine:health', 'Health Engine', '1.0.0');
        this.#metrics = this.ensureRepo(stores.metrics);
        this.#checks = this.ensureRepo(stores.checks);

        this.handleCommand(LogHealthMetricCommand, (cmd, raw) => this.#logMetric(cmd, raw));
        this.handleCommand(LogRecoveryCheckCommand, (cmd, raw) => this.#logRecovery(cmd, raw));
        this.handleQuery(HealthStatusQuery, () => this.#getStatus());
    }

    #computeScores(sleep: number, energy: number, stress: number, moveBonus = 0) {
        const recoveryCapacity = r3(this.clamp01(0.42 * sleep + 0.38 * energy + 0.2 * (1 - stress) + moveBonus));
        const burnoutRisk = r3(this.clamp01(0.5 * stress + 0.5 * (1 - recoveryCapacity)));
        return { recoveryCapacity, burnoutRisk };
    }

    async #logMetric(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const metricType = this.oneOf(raw['metricType'], HEALTH_METRIC_TYPES, 'metricType');
        const value = raw['value'];
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
            return this.fail('value must be a non-negative finite number.');
        }
        const now = Date.now();
        const note = this.optStr(raw, 'note');
        const metric: HealthMetric = {
            id: `hm-${randomUUID()}`,
            metricType,
            value,
            unit: this.optStr(raw, 'unit') ?? DEFAULT_UNITS[metricType],
            recordedAt: now,
            ...(note ? { note } : {})
        };
        await this.#metrics.save(metric);
        return this.ok(
            [this.makeEvent(HealthEvents.HealthMetricLogged, { metricId: metric.id, metricType, value, unit: metric.unit }, command.metadata.correlationId, now)],
            metric
        );
    }

    async #logRecovery(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const sleepRaw = raw['sleepQuality'] ?? (typeof raw['sleepHours'] === 'number' ? raw['sleepHours'] / 8 : undefined);
        const energyRaw = raw['energyLevel'] ?? raw['energy'];
        if (typeof sleepRaw !== 'number' || !Number.isFinite(sleepRaw) || typeof energyRaw !== 'number' || !Number.isFinite(energyRaw)) {
            return this.fail('LogRecoveryCheck requires numeric sleepQuality (or sleepHours) and energyLevel.');
        }

        const sleepQuality = this.clamp01(sleepRaw);
        const energyLevel = this.clamp01(normScore(energyRaw));
        const stressLoad = this.clamp01(raw['stressLoad'] ?? raw['stress'], 0.3);
        const { recoveryCapacity, burnoutRisk } = this.#computeScores(sleepQuality, energyLevel, stressLoad);

        const now = Date.now();
        const note = this.optStr(raw, 'note');
        const check: RecoveryCheck = {
            id: `rec-${randomUUID()}`,
            sleepQuality,
            energyLevel,
            stressLoad,
            recoveryCapacity,
            burnoutRisk,
            recordedAt: now,
            ...(note ? { note } : {})
        };
        await this.#checks.save(check);

        const events = [this.makeEvent(HealthEvents.RecoveryChecked, { checkId: check.id, recoveryCapacity, burnoutRisk }, command.metadata.correlationId, now)];
        if (burnoutRisk >= 0.7) {
            events.push(
                this.makeEvent(HealthEvents.RecoveryAlertRaised, { checkId: check.id, burnoutRisk, recoveryCapacity, reason: 'Burnout risk >= 0.7' }, command.metadata.correlationId, now)
            );
        }
        return this.ok(events, check);
    }

    async #getStatus() {
        const [metrics, checks] = await Promise.all([this.#metrics.getAll(), this.#checks.getAll()]);
        metrics.sort((a, b) => b.recordedAt - a.recordedAt);
        checks.sort((a, b) => b.recordedAt - a.recordedAt);

        const latestByType = new Map<HealthMetricType, HealthMetric>();
        for (const m of metrics) if (!latestByType.has(m.metricType)) latestByType.set(m.metricType, m);
        const latestCheck = checks[0] ?? null;

        if (!latestCheck && metrics.length === 0) {
            return this.qOk({ status: 'baseline', recoveryCapacity: 0.5, burnoutRisk: 0.2, metricCount: 0, checkCount: 0, latestCheck: null, latestMetrics: {} });
        }

        const sleepMetric = latestByType.get('sleep_hours');
        const energyMetric = latestByType.get('energy');
        const stressMetric = latestByType.get('stress');
        const moveMetric = latestByType.get('movement_minutes');
        const sleepScore = latestCheck ? latestCheck.sleepQuality : sleepMetric ? this.clamp01(sleepMetric.value / 8) : 0.65;
        const energyScore = latestCheck ? latestCheck.energyLevel : energyMetric ? normScore(energyMetric.value) : 0.65;
        const stressLoad = latestCheck ? latestCheck.stressLoad : stressMetric ? normScore(stressMetric.value) : 0.3;
        const moveBonus = moveMetric ? Math.min(0.05, (moveMetric.value / 45) * 0.05) : 0;

        const { recoveryCapacity, burnoutRisk } = this.#computeScores(sleepScore, energyScore, stressLoad, moveBonus);
        return this.qOk({
            status: burnoutRisk >= 0.7 ? 'strained' : recoveryCapacity >= 0.7 ? 'optimal' : 'moderate',
            recoveryCapacity,
            burnoutRisk,
            metricCount: metrics.length,
            checkCount: checks.length,
            latestCheck,
            latestMetrics: Object.fromEntries(latestByType.entries())
        });
    }
}
