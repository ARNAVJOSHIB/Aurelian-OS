// src/engines/agency/types.ts
//
// Domain contracts for the Agency Engine (RFC-002, SDD-002).
// Enforces the separation between multidimensional Agency State and derived
// observational Agency Score (RFC-002 §17).

import type { IRepository } from '../../storage/IRepository.ts';

// ---------------------------------------------------------------------------
// Kernel-facing Command, Query, and Event names (RFC-002 §11-§13)
// ---------------------------------------------------------------------------

export const AssessAgencyCommand = 'AssessAgency';
export const EvaluateInterventionCommand = 'EvaluateIntervention';
export const RegisterObservationCommand = 'RegisterObservation';
export const RecalculateAgencyCommand = 'RecalculateAgency';

export const CurrentAgencyStateQuery = 'CurrentAgencyState';
export const CurrentAgencyScoreQuery = 'CurrentAgencyScore';
export const HistoricalAgencyTrendQuery = 'HistoricalAgencyTrend';
export const ActiveConstraintsQuery = 'ActiveConstraints';
export const RecommendedInterventionsQuery = 'RecommendedInterventions';
export const AssessmentConfidenceQuery = 'AssessmentConfidence';

export const AgencyEvents = {
    AgencyAssessed: 'AgencyAssessed',
    AgencyChanged: 'AgencyChanged',
    InterventionRecommended: 'InterventionRecommended',
    InterventionAccepted: 'InterventionAccepted',
    InterventionRejected: 'InterventionRejected',
    InterventionCompleted: 'InterventionCompleted',
    AgencyTrendUpdated: 'AgencyTrendUpdated',
    ObservationRegistered: 'ObservationRegistered'
} as const;

// ---------------------------------------------------------------------------
// Agency Dimensions & State (RFC-002 §5, §17)
// ---------------------------------------------------------------------------

export const AGENCY_DIMENSIONS = [
    'clarity',
    'execution',
    'attention',
    'learning',
    'autonomy'
] as const;

export type AgencyDimension = (typeof AGENCY_DIMENSIONS)[number];

export const OBSERVATION_SIGNALS = ['positive', 'negative', 'neutral'] as const;
export type ObservationSignal = (typeof OBSERVATION_SIGNALS)[number];

export interface Observation {
    id: string;
    dimension: AgencyDimension;
    signal: ObservationSignal;
    /** Magnitude in [0.05, 1.0]. */
    intensity: number;
    summary: string;
    source: string;
    tags: string[];
    timestamp: number;
    correlationId?: string;
}

export type AgencyDimensions = Record<AgencyDimension, number>;

export type AgencyStateStatus = 'baseline' | 'evolving' | 'constrained';

export interface AgencyStateSnapshot {
    id: string;
    status: AgencyStateStatus;
    dimensions: AgencyDimensions;
    /** Strictly observational composite in [0, 100] derived from dimensions. */
    derivedScore: number;
    /** Honest evidence-based confidence in [0.15, 0.98]. */
    confidence: number;
    coveredDimensions: AgencyDimension[];
    missingDimensions: AgencyDimension[];
    uncertaintyNotes: string[];
    observationCount: number;
    assessedAt: number;
    focusContext?: string;
    note?: string;
}

// ---------------------------------------------------------------------------
// Constraints & Advisory Interventions (RFC-002 §8, §15, ADR-003)
// ---------------------------------------------------------------------------

export type ConstraintCode =
    | 'low_goal_clarity'
    | 'execution_gap'
    | 'high_cognitive_load'
    | 'insufficient_reflection'
    | 'reactive_drift'
    | 'low_evidence_coverage';

export type ConstraintSeverity = 'low' | 'medium' | 'high';

export interface Constraint {
    id: string;
    code: ConstraintCode;
    dimension: AgencyDimension;
    severity: ConstraintSeverity;
    title: string;
    description: string;
    evidenceIds: string[];
    active: boolean;
    detectedAt: number;
}

export interface InterventionAlternative {
    id: string;
    title: string;
    description: string;
    tradeoff: string;
}

export type InterventionStatus = 'recommended' | 'accepted' | 'rejected' | 'completed';

export interface Intervention {
    id: string;
    constraintId: string;
    constraintCode: ConstraintCode;
    targetDimension: AgencyDimension;
    title: string;
    /** INV-010: Every recommendation includes explicit rationale. */
    rationale: string;
    /** RFC-002 §15: Inputs remain traceable. */
    evidenceIds: string[];
    /** ADR-003 §5: Alternatives before selection. */
    alternatives: InterventionAlternative[];
    status: InterventionStatus;
    /** RFC-002 §15: Recommendations remain advisory. */
    advisory: true;
    recommendedAt: number;
    decidedAt?: number;
    completedAt?: number;
    userNote?: string;
    outcomeImpact?: number;
}

// ---------------------------------------------------------------------------
// Trend & Query Outputs
// ---------------------------------------------------------------------------

export type TrendDirection = 'improving' | 'stable' | 'declining' | 'insufficient_data';

export interface AgencyTrendPoint {
    assessmentId: string;
    timestamp: number;
    score: number;
    confidence: number;
    dimensions: AgencyDimensions;
}

export interface AgencyTrendSummary {
    trend: TrendDirection;
    delta: number;
    points: AgencyTrendPoint[];
}

// ---------------------------------------------------------------------------
// Command Inputs
// ---------------------------------------------------------------------------

export interface RegisterObservationInput {
    dimension: AgencyDimension;
    signal: ObservationSignal;
    summary: string;
    intensity?: number;
    source?: string;
    tags?: string[];
    timestamp?: number;
}

export interface AssessAgencyInput {
    focusContext?: string;
    note?: string;
}

export type InterventionDecision = 'accept' | 'reject' | 'complete';

export interface EvaluateInterventionInput {
    interventionId: string;
    decision: InterventionDecision;
    note?: string;
    outcomeImpact?: number;
}

// ---------------------------------------------------------------------------
// Repository Bundle
// ---------------------------------------------------------------------------

export interface AgencyStores {
    observations: IRepository<Observation>;
    assessments: IRepository<AgencyStateSnapshot>;
    constraints: IRepository<Constraint>;
    interventions: IRepository<Intervention>;
}
