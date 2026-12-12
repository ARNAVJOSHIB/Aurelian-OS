// src/engines/simulation/SimulationEngine.ts
// Deterministic counterfactual horizon modeling and resilience engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const RunCounterfactualSimulationCommand = 'RunCounterfactualSimulation';
export const ListSimulationsQuery = 'ListSimulationsQuery';

export const SimulationEvents = {
    SimulationCompleted: 'SimulationCompleted'
} as const;

export interface SimulationPoint {
    month: number;
    agencyScore: number;
    reserve: number;
    depleted: boolean;
}

export interface SimulationRun {
    id: string;
    label: string;
    horizonMonths: number;
    initialAgencyScore: number;
    monthlyAgencyDelta: number;
    monthlyBurn: number;
    monthlyIncome: number;
    reserve: number;
    shockFactor: number;
    projectedScore: number;
    finalReserve: number;
    monthsUntilDepletion: number | null;
    resilienceVerdict: 'resilient' | 'strained' | 'fragile';
    runwayCurve: SimulationPoint[];
    createdAt: number;
}

export interface SimulationStores {
    simulations: IRepository<SimulationRun>;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

export class SimulationEngine extends BaseEngine {
    readonly #simulations;

    constructor(stores: Partial<SimulationStores> = {}) {
        super('engine:simulation', 'Simulation Engine', '1.0.0');
        this.#simulations = this.ensureRepo(stores.simulations);

        this.handleCommand(RunCounterfactualSimulationCommand, (cmd, raw) => this.#runSimulation(cmd, raw));
        this.handleQuery(ListSimulationsQuery, async () => {
            const simulations = (await this.#simulations.getAll()).sort((a, b) => b.createdAt - a.createdAt);
            return this.qOk({ simulations, totalSimulations: simulations.length });
        });
    }

    async #runSimulation(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const horizonRaw = raw['horizonMonths'] ?? 12;
        if (typeof horizonRaw !== 'number' || !Number.isInteger(horizonRaw) || horizonRaw < 1 || horizonRaw > 120) {
            return this.fail('horizonMonths must be an integer between 1 and 120.');
        }

        const initRaw = raw['initialAgencyScore'] ?? 50;
        const deltaRaw = raw['monthlyAgencyDelta'] ?? 0;
        const burnRaw = raw['monthlyBurn'] ?? 0;
        const incomeRaw = raw['monthlyIncome'] ?? 0;
        const reserveRaw = raw['reserve'] ?? 0;
        const shockRaw = raw['shockFactor'] ?? 0;

        for (const [k, v, min, max] of [
            ['initialAgencyScore', initRaw, 0, 100],
            ['monthlyAgencyDelta', deltaRaw, -100, 100],
            ['monthlyBurn', burnRaw, 0, Infinity],
            ['monthlyIncome', incomeRaw, 0, Infinity],
            ['reserve', reserveRaw, 0, Infinity],
            ['shockFactor', shockRaw, 0, 1]
        ] as const) {
            if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
                return this.fail(`${k} must be a finite number in [${min}, ${max}].`);
            }
        }

        const horizonMonths = horizonRaw;
        const initialAgencyScore = initRaw as number;
        const monthlyAgencyDelta = deltaRaw as number;
        const monthlyBurn = burnRaw as number;
        const monthlyIncome = incomeRaw as number;
        const reserve = reserveRaw as number;
        const shockFactor = shockRaw as number;

        const effectiveBurn = monthlyBurn * (1 + shockFactor * 0.5) - monthlyIncome * (1 - shockFactor * 0.3);
        const effectiveDelta = monthlyAgencyDelta * (1 - shockFactor * 0.6) - (shockFactor >= 0.5 ? shockFactor * 1.5 : 0);

        const runwayCurve: SimulationPoint[] = [];
        let curReserve = reserve;
        let curAgency = initialAgencyScore;
        let monthsUntilDepletion: number | null = null;

        for (let month = 1; month <= horizonMonths; month++) {
            curReserve = r2(Math.max(0, curReserve - effectiveBurn));
            const depleted = curReserve === 0 && effectiveBurn > 0;
            if (depleted && monthsUntilDepletion === null) monthsUntilDepletion = month;
            curAgency = r2(Math.min(100, Math.max(0, curAgency + effectiveDelta - (depleted ? 2 : 0))));
            runwayCurve.push({ month, agencyScore: curAgency, reserve: curReserve, depleted });
        }

        const lastPoint = runwayCurve[runwayCurve.length - 1]!;
        const resilienceVerdict: SimulationRun['resilienceVerdict'] =
            monthsUntilDepletion === null && lastPoint.agencyScore >= initialAgencyScore
                ? 'resilient'
                : (monthsUntilDepletion !== null && monthsUntilDepletion <= Math.ceil(horizonMonths / 2)) || lastPoint.agencyScore < 40
                    ? 'fragile'
                    : 'strained';

        const now = Date.now();
        const run: SimulationRun = {
            id: `sim-${randomUUID()}`,
            label: this.optStr(raw, 'label') ?? 'Counterfactual Scenario',
            horizonMonths,
            initialAgencyScore,
            monthlyAgencyDelta,
            monthlyBurn,
            monthlyIncome,
            reserve,
            shockFactor,
            projectedScore: lastPoint.agencyScore,
            finalReserve: lastPoint.reserve,
            monthsUntilDepletion,
            resilienceVerdict,
            runwayCurve,
            createdAt: now
        };
        await this.#simulations.save(run);

        return this.ok(
            [
                this.makeEvent(
                    SimulationEvents.SimulationCompleted,
                    {
                        simulationId: run.id,
                        label: run.label,
                        horizonMonths,
                        projectedScore: run.projectedScore,
                        finalReserve: run.finalReserve,
                        monthsUntilDepletion,
                        resilienceVerdict
                    },
                    command.metadata.correlationId,
                    now
                )
            ],
            run
        );
    }
}
