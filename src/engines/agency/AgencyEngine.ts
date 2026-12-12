// src/engines/agency/AgencyEngine.ts
// Primary cognitive engine operationalizing RFC-002 and SDD-002 via declarative BaseEngine routing.

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult, Event } from '../../kernel/interfaces/index.ts';
import {
    buildInterventionForConstraint,
    computeAgencyDimensions,
    computeAgencyTrend,
    computeConfidence,
    deriveAgencyScore,
    deriveStateStatus,
    identifyConstraints,
    sortObservations
} from './AgencyModel.ts';
import {
    ActiveConstraintsQuery,
    AGENCY_DIMENSIONS,
    AgencyEvents,
    AssessAgencyCommand,
    AssessmentConfidenceQuery,
    CurrentAgencyScoreQuery,
    CurrentAgencyStateQuery,
    EvaluateInterventionCommand,
    HistoricalAgencyTrendQuery,
    OBSERVATION_SIGNALS,
    RecalculateAgencyCommand,
    RecommendedInterventionsQuery,
    RegisterObservationCommand
} from './types.ts';
import type {
    AgencyStateSnapshot,
    AgencyStores,
    Intervention,
    InterventionDecision,
    Observation
} from './types.ts';

const DECISIONS: readonly InterventionDecision[] = ['accept', 'reject', 'complete'];

export class AgencyEngine extends BaseEngine {
    readonly #stores: AgencyStores;

    constructor(stores: Partial<AgencyStores> = {}) {
        super('engine:agency', 'Agency Engine', '1.0.0');
        this.#stores = {
            observations: this.ensureRepo(stores.observations),
            assessments: this.ensureRepo(stores.assessments),
            constraints: this.ensureRepo(stores.constraints),
            interventions: this.ensureRepo(stores.interventions)
        };

        this.handleCommand(RegisterObservationCommand, (cmd, raw) => this.#registerObservation(cmd, raw));
        this.handleCommand(AssessAgencyCommand, (cmd, raw) => this.#assessAgency(cmd, raw));
        this.handleCommand(EvaluateInterventionCommand, (cmd, raw) => this.#evaluateIntervention(cmd, raw));
        this.handleCommand(RecalculateAgencyCommand, (cmd, raw) =>
            this.#assessAgency(cmd, {
                note: this.optStr(raw, 'reason') ?? 'Recalculated from persisted observation and outcome history'
            })
        );

        this.handleQuery(CurrentAgencyStateQuery, async () => {
            const s = await this.#readState();
            return this.qOk({
                status: s.status,
                dimensions: s.dimensions,
                updatedAt: s.latestSnapshot?.assessedAt ?? null,
                observationCount: s.observations.length,
                activeConstraintCount: s.activeConstraints.length,
                activeInterventionCount: s.interventions.filter(
                    i => i.status === 'recommended' || i.status === 'accepted'
                ).length
            });
        });

        this.handleQuery(CurrentAgencyScoreQuery, async () => {
            const s = await this.#readState();
            return this.qOk({
                score: s.derivedScore,
                confidence: s.confidence.confidence,
                basis: 'derived-observational',
                dimensions: s.dimensions
            });
        });

        this.handleQuery(HistoricalAgencyTrendQuery, async () =>
            this.qOk(computeAgencyTrend(await this.#stores.assessments.getAll()))
        );

        this.handleQuery(ActiveConstraintsQuery, async () =>
            this.qOk({ constraints: (await this.#readState()).activeConstraints })
        );

        this.handleQuery(RecommendedInterventionsQuery, async () =>
            this.qOk({
                interventions: (await this.#stores.interventions.getAll()).sort((a, b) => b.recommendedAt - a.recommendedAt)
            })
        );

        this.handleQuery(AssessmentConfidenceQuery, async () => {
            const s = await this.#readState();
            return this.qOk({
                confidence: s.confidence.confidence,
                observationCount: s.observations.length,
                coveredDimensions: s.confidence.coveredDimensions,
                missingDimensions: s.confidence.missingDimensions,
                uncertaintyNotes: s.confidence.uncertaintyNotes
            });
        });
    }

    async #readAll() {
        const [observations, assessments, constraints, interventions] = await Promise.all([
            this.#stores.observations.getAll(),
            this.#stores.assessments.getAll(),
            this.#stores.constraints.getAll(),
            this.#stores.interventions.getAll()
        ]);
        return { observations, assessments, constraints, interventions };
    }

    async #readState() {
        const { observations, assessments, constraints, interventions } = await this.#readAll();
        const latestSnapshot = this.#latestAssessment(assessments);
        const dimensions = latestSnapshot?.dimensions ?? computeAgencyDimensions(observations, interventions);
        const derivedScore = latestSnapshot?.derivedScore ?? deriveAgencyScore(dimensions);
        const confidence = computeConfidence(observations, interventions);
        const activeConstraints =
            latestSnapshot !== undefined
                ? constraints.filter(c => c.active)
                : identifyConstraints(dimensions, observations, Date.now(), interventions);
        const status = latestSnapshot?.status ?? deriveStateStatus(observations.length, activeConstraints);
        return { observations, assessments, activeConstraints, interventions, latestSnapshot, dimensions, derivedScore, confidence, status };
    }

    async #registerObservation(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const dimension = this.oneOf(raw['dimension'], AGENCY_DIMENSIONS, 'observation dimension');
        const signal = this.oneOf(raw['signal'], OBSERVATION_SIGNALS, 'observation signal');
        const summary = this.reqStr(raw, 'summary', 'Observation summary must be a non-empty string.');

        if (raw['intensity'] !== undefined && (typeof raw['intensity'] !== 'number' || !Number.isFinite(raw['intensity']) || raw['intensity'] < 0 || raw['intensity'] > 1)) {
            return this.fail('Observation intensity must be a finite number between 0 and 1.');
        }
        if (raw['timestamp'] !== undefined && (typeof raw['timestamp'] !== 'number' || !Number.isFinite(raw['timestamp']))) {
            return this.fail('Observation timestamp must be a finite number.');
        }
        if (raw['tags'] !== undefined && (!Array.isArray(raw['tags']) || raw['tags'].some(t => typeof t !== 'string'))) {
            return this.fail('Observation tags must be an array of strings.');
        }

        const now = (raw['timestamp'] as number | undefined) ?? Date.now();
        const observation: Observation = {
            id: `obs-${randomUUID()}`,
            dimension,
            signal,
            intensity: (raw['intensity'] as number | undefined) ?? 0.6,
            summary,
            source: this.optStr(raw, 'source') ?? command.metadata.source,
            tags: this.trimTags(raw['tags']),
            timestamp: now,
            correlationId: command.metadata.correlationId
        };

        await this.#stores.observations.save(observation);
        return this.ok(
            [
                this.makeEvent(
                    AgencyEvents.ObservationRegistered,
                    {
                        observationId: observation.id,
                        dimension: observation.dimension,
                        signal: observation.signal,
                        intensity: observation.intensity,
                        summary: observation.summary
                    },
                    command.metadata.correlationId,
                    now
                )
            ],
            observation
        );
    }

    async #assessAgency(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const now = Date.now();
        const { observations, assessments: existingAssessments, constraints: existingConstraints, interventions: existingInterventions } =
            await this.#readAll();

        const previous = this.#latestAssessment(existingAssessments);
        const dimensions = computeAgencyDimensions(observations, existingInterventions);
        const derivedScore = deriveAgencyScore(dimensions);
        const confidence = computeConfidence(observations, existingInterventions);
        const detectedConstraints = identifyConstraints(dimensions, observations, now, existingInterventions);
        const focusContext = this.optStr(raw, 'focusContext');
        const note = this.optStr(raw, 'note');

        const snapshot: AgencyStateSnapshot = {
            id: `assess-${randomUUID()}`,
            status: deriveStateStatus(observations.length, detectedConstraints),
            dimensions,
            derivedScore,
            confidence: confidence.confidence,
            coveredDimensions: confidence.coveredDimensions,
            missingDimensions: confidence.missingDimensions,
            uncertaintyNotes: confidence.uncertaintyNotes,
            observationCount: observations.length,
            assessedAt: now,
            ...(focusContext ? { focusContext } : {}),
            ...(note ? { note } : {})
        };
        await this.#stores.assessments.save(snapshot);

        const detectedIds = new Set(detectedConstraints.map(c => c.id));
        for (const old of existingConstraints) {
            if (old.active && !detectedIds.has(old.id)) await this.#stores.constraints.save({ ...old, active: false });
        }
        for (const current of detectedConstraints) await this.#stores.constraints.save(current);

        const corr = command.metadata.correlationId;
        const events: Event[] = [
            this.makeEvent(
                AgencyEvents.AgencyAssessed,
                {
                    assessmentId: snapshot.id,
                    status: snapshot.status,
                    dimensions: snapshot.dimensions,
                    derivedScore: snapshot.derivedScore,
                    confidence: snapshot.confidence,
                    constraintCount: detectedConstraints.length
                },
                corr,
                now
            )
        ];

        const newInterventions: Intervention[] = [];
        const sortedObs = sortObservations(observations);
        for (const constraint of detectedConstraints) {
            if (existingInterventions.some(i => i.constraintCode === constraint.code && (i.status === 'recommended' || i.status === 'accepted'))) {
                continue;
            }
            const latestClosed = existingInterventions
                .filter(i => i.constraintCode === constraint.code && (i.status === 'rejected' || (i.status === 'completed' && (i.outcomeImpact ?? 0) > 0)))
                .sort((a, b) => (b.completedAt ?? b.decidedAt ?? 0) - (a.completedAt ?? a.decidedAt ?? 0))[0];

            if (latestClosed) {
                const closedAt = latestClosed.completedAt ?? latestClosed.decidedAt ?? latestClosed.recommendedAt;
                if (!sortedObs.some(o => o.dimension === constraint.dimension && o.signal === 'negative' && o.timestamp > closedAt)) {
                    continue;
                }
            }

            const rec = buildInterventionForConstraint(constraint, dimensions, () => `int-${randomUUID()}`, now);
            if (rec) {
                await this.#stores.interventions.save(rec);
                newInterventions.push(rec);
                events.push(
                    this.makeEvent(
                        AgencyEvents.InterventionRecommended,
                        {
                            interventionId: rec.id,
                            constraintId: rec.constraintId,
                            targetDimension: rec.targetDimension,
                            title: rec.title,
                            rationale: rec.rationale,
                            evidenceIds: rec.evidenceIds,
                            advisory: true
                        },
                        corr,
                        now
                    )
                );
            }
        }

        if (previous && (previous.derivedScore !== snapshot.derivedScore || AGENCY_DIMENSIONS.some(d => previous.dimensions[d] !== snapshot.dimensions[d]))) {
            events.push(
                this.makeEvent(
                    AgencyEvents.AgencyChanged,
                    {
                        previousScore: previous.derivedScore,
                        newScore: snapshot.derivedScore,
                        previousDimensions: previous.dimensions,
                        newDimensions: snapshot.dimensions
                    },
                    corr,
                    now
                )
            );
        }

        const trend = computeAgencyTrend([...existingAssessments, snapshot]);
        events.push(
            this.makeEvent(
                AgencyEvents.AgencyTrendUpdated,
                { trend: trend.trend, delta: trend.delta, pointCount: trend.points.length },
                corr,
                now
            )
        );

        return this.ok(events, { assessment: snapshot, constraints: detectedConstraints, newInterventions, trend });
    }

    async #evaluateIntervention(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const interventionId = this.reqStr(raw, 'interventionId', 'EvaluateIntervention requires a non-empty interventionId.');
        const decision = this.oneOf(raw['decision'], DECISIONS, 'decision');
        if (raw['outcomeImpact'] !== undefined && (typeof raw['outcomeImpact'] !== 'number' || !Number.isFinite(raw['outcomeImpact']) || raw['outcomeImpact'] < -1 || raw['outcomeImpact'] > 1)) {
            return this.fail('outcomeImpact must be a finite number between -1 and 1.');
        }
        if (raw['note'] !== undefined && typeof raw['note'] !== 'string') {
            return this.fail('Evaluation note must be a string.');
        }

        const existing = await this.#stores.interventions.getById(interventionId);
        if (!existing) return this.fail(`Intervention "${interventionId}" not found.`);

        const allowedFrom =
            decision === 'accept' ? ['recommended'] : ['recommended', 'accepted'];
        if (!allowedFrom.includes(existing.status)) {
            return this.fail(`Cannot ${decision} intervention "${existing.id}" in status "${existing.status}".`);
        }

        const now = Date.now();
        const note = typeof raw['note'] === 'string' ? raw['note'].trim() : undefined;
        const corr = command.metadata.correlationId;

        if (decision === 'accept' || decision === 'reject') {
            const updated: Intervention = {
                ...existing,
                status: decision === 'accept' ? 'accepted' : 'rejected',
                decidedAt: now,
                ...(note !== undefined ? { userNote: note } : {})
            };
            await this.#stores.interventions.save(updated);
            // User authority preserved (ADR-003): rejecting produces zero state/score penalty.
            const evType = decision === 'accept' ? AgencyEvents.InterventionAccepted : AgencyEvents.InterventionRejected;
            return this.ok(
                [
                    this.makeEvent(
                        evType,
                        { interventionId: updated.id, targetDimension: updated.targetDimension, note: updated.userNote },
                        corr,
                        now
                    )
                ],
                updated
            );
        }

        const outcomeImpact = (raw['outcomeImpact'] as number | undefined) ?? 0.5;
        const updated: Intervention = {
            ...existing,
            status: 'completed',
            decidedAt: existing.decidedAt ?? now,
            completedAt: now,
            outcomeImpact,
            ...(note !== undefined ? { userNote: note } : {})
        };
        await this.#stores.interventions.save(updated);

        const events: Event[] = [
            this.makeEvent(
                AgencyEvents.InterventionCompleted,
                { interventionId: updated.id, targetDimension: updated.targetDimension, outcomeImpact, note: updated.userNote },
                corr,
                now
            )
        ];
        const assessResult = await this.#assessAgency(command, { note: `Outcome evaluation for intervention ${updated.id}` });
        events.push(...assessResult.events);
        return this.ok(events, { intervention: updated, assessmentResult: assessResult.output });
    }

    #latestAssessment(assessments: readonly AgencyStateSnapshot[]): AgencyStateSnapshot | undefined {
        return [...assessments].sort((a, b) =>
            a.assessedAt !== b.assessedAt ? b.assessedAt - a.assessedAt : b.id.localeCompare(a.id)
        )[0];
    }
}
