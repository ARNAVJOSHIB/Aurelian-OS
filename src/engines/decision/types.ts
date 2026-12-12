// src/engines/decision/types.ts

import type { IRepository } from '../../storage/IRepository.ts';

export const CreateDecisionCommand = 'CreateDecision';
export const CommitDecisionCommand = 'CommitDecision';
export const ReviewDecisionOutcomeCommand = 'ReviewDecisionOutcome';

export const ListDecisionsQuery = 'ListDecisions';
export const GetDecisionQuery = 'GetDecision';
export const PendingDecisionsQuery = 'PendingDecisions';

export const DecisionEvents = {
    DecisionCreated: 'DecisionCreated',
    DecisionCommitted: 'DecisionCommitted',
    DecisionReviewed: 'DecisionReviewed'
} as const;

export const REVERSIBILITY_LEVELS = ['reversible', 'hard_to_reverse', 'irreversible'] as const;
export type Reversibility = (typeof REVERSIBILITY_LEVELS)[number];

export interface DecisionAlternative {
    id: string;
    title: string;
    pros: string[];
    cons: string[];
    risk: string;
}

export type DecisionStatus = 'under_review' | 'decided' | 'reviewed';

export interface Decision {
    id: string;
    prompt: string;
    alternatives: DecisionAlternative[];
    reversibility: Reversibility;
    evidenceIds: string[];
    missionId?: string;
    chosenAlternativeId?: string;
    rationale?: string;
    confidence: number;
    status: DecisionStatus;
    actualOutcome?: string;
    qualityScore?: number;
    lessons?: string[];
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface DecisionStores {
    decisions: IRepository<Decision>;
}
