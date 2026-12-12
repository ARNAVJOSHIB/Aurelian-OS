// src/engines/agency/AgencyModel.ts
// Pure, deterministic cognitive model for the Agency Engine (SDD-002 §4.2-§4.3).
// Separates multidimensional Agency State from derived observational Agency Score (RFC-002 §17, INV-008).

import { AGENCY_DIMENSIONS } from './types.ts';
import type {
    AgencyDimension,
    AgencyDimensions,
    AgencyStateSnapshot,
    AgencyStateStatus,
    AgencyTrendPoint,
    AgencyTrendSummary,
    Constraint,
    ConstraintCode,
    ConstraintSeverity,
    Intervention,
    InterventionAlternative,
    Observation,
    TrendDirection
} from './types.ts';

/** Observational weights per RFC-002 §17; sums to 1.0. */
export const DIMENSION_WEIGHTS: Readonly<Record<AgencyDimension, number>> = {
    clarity: 0.22,
    execution: 0.24,
    attention: 0.22,
    learning: 0.16,
    autonomy: 0.16
} as const;

const PRIOR_STRENGTH = 1.5;
const RECENCY_DECAY = 0.85;
const CONSTRAINT_THRESHOLD = 0.45;

const round2 = (n: number): number => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const byTimeId = (a: { timestamp: number; id: string }, b: { timestamp: number; id: string }): number =>
    a.timestamp !== b.timestamp ? a.timestamp - b.timestamp : a.id.localeCompare(b.id);

interface SignalEvidence {
    id: string;
    dimension: AgencyDimension;
    signedValue: number;
    weightMultiplier: number;
    timestamp: number;
}

/** Derives scalar Agency Score (0..100) from multidimensional Agency State (RFC-007 §3.2). */
export function deriveAgencyScore(dimensions: AgencyDimensions): number {
    let weighted = 0;
    let maxShortfall = 0;
    for (const dim of AGENCY_DIMENSIONS) {
        const val = dimensions[dim];
        weighted += val * DIMENSION_WEIGHTS[dim];
        maxShortfall = Math.max(maxShortfall, Math.max(0, CONSTRAINT_THRESHOLD - val));
    }
    return Math.round(clamp(weighted - 0.25 * maxShortfall, 0, 1) * 100);
}

/** Sorts observations chronologically and deterministically by timestamp then id. */
export function sortObservations(observations: readonly Observation[]): Observation[] {
    return [...observations].sort(byTimeId);
}

/** Computes multidimensional Agency State from observations and completed outcomes. */
export function computeAgencyDimensions(
    observations: readonly Observation[],
    interventions: readonly Intervention[]
): AgencyDimensions {
    const byDimension: Record<AgencyDimension, SignalEvidence[]> = {
        clarity: [], execution: [], attention: [], learning: [], autonomy: []
    };

    for (const obs of sortObservations(observations)) {
        const sign = obs.signal === 'positive' ? 1 : obs.signal === 'negative' ? -1 : 0;
        byDimension[obs.dimension].push({
            id: obs.id,
            dimension: obs.dimension,
            signedValue: sign * clamp(obs.intensity, 0.05, 1),
            weightMultiplier: 1,
            timestamp: obs.timestamp
        });
    }

    // Completed interventions contribute deliberate outcome evidence; rejections carry zero penalty (ADR-003).
    for (const item of interventions) {
        if (item.status === 'completed' && item.outcomeImpact !== undefined) {
            byDimension[item.targetDimension].push({
                id: item.id,
                dimension: item.targetDimension,
                signedValue: clamp(item.outcomeImpact, -1, 1),
                weightMultiplier: 2,
                timestamp: item.completedAt ?? item.recommendedAt
            });
        }
    }

    const result = {} as AgencyDimensions;
    for (const dim of AGENCY_DIMENSIONS) {
        const series = byDimension[dim].sort(byTimeId);
        if (series.length === 0) {
            result[dim] = 0.5;
            continue;
        }

        let weightedSignal = 0;
        let totalWeight = 0;
        for (let i = 0; i < series.length; i++) {
            const entry = series[i]!;
            const weight = Math.max(0.1, Math.pow(RECENCY_DECAY, series.length - 1 - i)) * entry.weightMultiplier;
            weightedSignal += weight * entry.signedValue;
            totalWeight += weight;
        }
        result[dim] = round2(clamp(0.5 + 0.5 * (weightedSignal / (PRIOR_STRENGTH + totalWeight)), 0.05, 0.98));
    }
    return result;
}

export interface ConfidenceSummary {
    confidence: number;
    coveredDimensions: AgencyDimension[];
    missingDimensions: AgencyDimension[];
    uncertaintyNotes: string[];
}

/** Computes assessment confidence honestly from evidence breadth and volume (RFC-002 §16). */
export function computeConfidence(
    observations: readonly Observation[],
    interventions: readonly Intervention[]
): ConfidenceSummary {
    const covered = new Set<AgencyDimension>();
    for (const obs of observations) covered.add(obs.dimension);
    let completedCount = 0;
    for (const item of interventions) {
        if (item.status === 'completed' && item.outcomeImpact !== undefined) {
            covered.add(item.targetDimension);
            completedCount += 1;
        }
    }

    const coveredDimensions = AGENCY_DIMENSIONS.filter(d => covered.has(d));
    const missingDimensions = AGENCY_DIMENSIONS.filter(d => !covered.has(d));
    const evidenceCount = observations.length + completedCount;
    const uncertaintyNotes: string[] = [];

    if (evidenceCount === 0) {
        uncertaintyNotes.push('No observations registered yet; state reflects neutral baseline prior.');
        return { confidence: 0.15, coveredDimensions, missingDimensions, uncertaintyNotes };
    }
    if (missingDimensions.length > 0) {
        uncertaintyNotes.push(`Missing direct evidence for: ${missingDimensions.join(', ')}.`);
    }
    if (evidenceCount < 5) {
        uncertaintyNotes.push(`Limited sample (${evidenceCount} evidence items); state remains provisional.`);
    }

    const coverageFactor = coveredDimensions.length / AGENCY_DIMENSIONS.length;
    const volumeFactor = Math.min(1, evidenceCount / 10);
    return {
        confidence: round2(clamp(0.15 + 0.50 * coverageFactor + 0.35 * volumeFactor, 0.15, 0.98)),
        coveredDimensions,
        missingDimensions,
        uncertaintyNotes
    };
}

interface ConstraintSpec {
    code: ConstraintCode;
    title: string;
    description: string;
    recommendationTitle: string;
    rationalePrefix: string;
    alternatives: Omit<InterventionAlternative, 'id'>[];
}

const CONSTRAINT_CATALOG: Readonly<Record<AgencyDimension, ConstraintSpec>> = {
    clarity: {
        code: 'low_goal_clarity',
        title: 'Low Goal and Decision Clarity',
        description: 'Objectives or decision criteria show ambiguity or competing priorities.',
        recommendationTitle: 'Clarify Primary Decision Boundary',
        rationalePrefix: 'Clarity capacity is constrained',
        alternatives: [
            {
                title: 'Define Explicit Single-Outcome Criterion',
                description: 'Write one falsifiable success condition and one explicit non-goal for the active focus block.',
                tradeoff: 'Requires 10 minutes upfront; narrows short-term optionality.'
            },
            {
                title: 'Stage Decision Alternatives Matrix',
                description: 'List 2-3 concrete options with reversible vs irreversible consequences before committing.',
                tradeoff: 'Delays immediate execution slightly to avoid rework.'
            }
        ]
    },
    execution: {
        code: 'execution_gap',
        title: 'Intention-to-Execution Gap',
        description: 'Intended commitments are stalling or failing to convert into completed outcomes.',
        recommendationTitle: 'Reduce Work-in-Progress to First Verifiable Slice',
        rationalePrefix: 'Execution conversion is lagging',
        alternatives: [
            {
                title: 'Slice Active Commitment to 30-Minute Increment',
                description: 'Isolate one concrete deliverable verifiable today and defer secondary items.',
                tradeoff: 'Smaller visible scope in exchange for restored completion momentum.'
            },
            {
                title: 'Audit Blocker vs Scope Mismatch',
                description: 'Identify whether stall stems from missing prerequisite information or oversized scope.',
                tradeoff: 'Surfaces uncomfortable cut decisions early.'
            }
        ]
    },
    attention: {
        code: 'high_cognitive_load',
        title: 'High Cognitive Load and Attention Fragmentation',
        description: 'Sustained focus is degraded by context switching, interruptions, or excess commitments.',
        recommendationTitle: 'Protect Uninterrupted Deep-Work Block',
        rationalePrefix: 'Attention capacity is strained',
        alternatives: [
            {
                title: 'Consolidate Context Into Single 60-Minute Block',
                description: 'Suspend secondary channels and restrict active work to one problem domain.',
                tradeoff: 'Delayed responsiveness to non-urgent messages during the block.'
            },
            {
                title: 'Defer One Non-Critical Commitment',
                description: 'Move the lowest-leverage active obligation out of the current cycle.',
                tradeoff: 'Requires explicitly renegotiating or postponing one item.'
            }
        ]
    },
    learning: {
        code: 'insufficient_reflection',
        title: 'Insufficient Reflection and Knowledge Synthesis',
        description: 'Experiences and outcomes are accumulating without structured review or reusable insight.',
        recommendationTitle: 'Conduct Structured Outcome Reflection',
        rationalePrefix: 'Learning integration is trailing',
        alternatives: [
            {
                title: 'Run 10-Minute Post-Action Review',
                description: 'Record expected vs actual outcome and extract one reusable principle.',
                tradeoff: 'Trades short-term task throughput for compounding judgment.'
            },
            {
                title: 'Synthesize Open Notes Into Decision Rule',
                description: 'Distill recent observations into one explicit heuristic for future decisions.',
                tradeoff: 'Requires pausing input consumption.'
            }
        ]
    },
    autonomy: {
        code: 'reactive_drift',
        title: 'Reactive Drift and Reduced Autonomy',
        description: 'Actions are being driven disproportionately by external urgency rather than deliberate choice.',
        recommendationTitle: 'Reassert Intentional Priority Queue',
        rationalePrefix: 'Self-directed autonomy is weakened',
        alternatives: [
            {
                title: 'Replace Reactive Inbox Start With Planned Intention',
                description: 'Complete the first 45 minutes on a self-chosen priority before checking external queues.',
                tradeoff: 'External requests wait until the first focus cycle finishes.'
            },
            {
                title: 'Explicit Boundary Audit',
                description: 'Review current obligations and classify which were chosen vs inherited passively.',
                tradeoff: 'May require declining or rescoping inherited tasks.'
            }
        ]
    }
};

const severityFor = (score: number): ConstraintSeverity =>
    score < 0.32 ? 'high' : score < 0.40 ? 'medium' : 'low';

/** Identifies active cognitive constraints from Agency State and recent negative observations. */
export function identifyConstraints(
    dimensions: AgencyDimensions,
    observations: readonly Observation[],
    now: number,
    interventions: readonly Intervention[] = []
): Constraint[] {
    const sorted = sortObservations(observations);
    const detected: Constraint[] = [];

    for (const dim of AGENCY_DIMENSIONS) {
        const value = dimensions[dim];
        const dimObs = sorted.filter(o => o.dimension === dim);
        const negativeObs = dimObs.filter(o => o.signal === 'negative');
        const latestResolution = interventions
            .filter(i => i.status === 'completed' && i.targetDimension === dim && (i.outcomeImpact ?? 0) > 0)
            .reduce((max, i) => Math.max(max, i.completedAt ?? 0), 0);

        const lastTwo = dimObs.slice(-2);
        const recentNegativeStreak =
            lastTwo.length === 2 && lastTwo.every(o => o.signal === 'negative' && o.timestamp > latestResolution);

        if (value < CONSTRAINT_THRESHOLD || recentNegativeStreak) {
            const spec = CONSTRAINT_CATALOG[dim];
            const evidenceIds = (negativeObs.length > 0 ? negativeObs : dimObs).slice(-5).map(o => o.id);
            detected.push({
                id: `constraint:${dim}:${spec.code}`,
                code: spec.code,
                dimension: dim,
                severity: severityFor(value),
                title: spec.title,
                description: spec.description,
                evidenceIds,
                active: true,
                detectedAt: now
            });
        }
    }
    return detected;
}

/** Generates non-coercive advisory intervention candidates with explicit rationale and alternatives. */
export function buildInterventionForConstraint(
    constraint: Constraint,
    dimensions: AgencyDimensions,
    idFactory: () => string,
    now: number
): Intervention | null {
    if (constraint.code === 'low_evidence_coverage') return null;

    const spec = CONSTRAINT_CATALOG[constraint.dimension];
    const dimPct = Math.round(dimensions[constraint.dimension] * 100);
    return {
        id: idFactory(),
        constraintId: constraint.id,
        constraintCode: constraint.code,
        targetDimension: constraint.dimension,
        title: spec.recommendationTitle,
        rationale:
            `${spec.rationalePrefix} (${constraint.dimension} state at ${dimPct}% across ` +
            `${constraint.evidenceIds.length} linked observation(s); severity: ${constraint.severity}). ` +
            'Advisory only — select an alternative or reject without penalty.',
        evidenceIds: [...constraint.evidenceIds],
        alternatives: spec.alternatives.map((alt, idx) => ({
            id: `${constraint.code}-alt-${idx + 1}`,
            ...alt
        })),
        status: 'recommended',
        advisory: true,
        recommendedAt: now
    };
}

export function deriveStateStatus(observationCount: number, constraints: readonly Constraint[]): AgencyStateStatus {
    if (observationCount === 0) return 'baseline';
    return constraints.some(c => c.active) ? 'constrained' : 'evolving';
}

/** Computes historical Agency Trend from saved assessments (RFC-002 §12). */
export function computeAgencyTrend(assessments: readonly AgencyStateSnapshot[]): AgencyTrendSummary {
    const ordered = [...assessments].sort((a, b) =>
        a.assessedAt !== b.assessedAt ? a.assessedAt - b.assessedAt : a.id.localeCompare(b.id)
    );
    const points: AgencyTrendPoint[] = ordered.map(a => ({
        assessmentId: a.id,
        timestamp: a.assessedAt,
        score: a.derivedScore,
        confidence: a.confidence,
        dimensions: { ...a.dimensions }
    }));
    if (points.length < 2) return { trend: 'insufficient_data', delta: 0, points };

    const delta = points[points.length - 1]!.score - points[points.length - 2]!.score;
    const trend: TrendDirection = delta >= 2 ? 'improving' : delta <= -2 ? 'declining' : 'stable';
    return { trend, delta, points };
}
