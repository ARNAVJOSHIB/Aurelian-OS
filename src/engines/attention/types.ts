// src/engines/attention/types.ts

import type { IRepository } from '../../storage/IRepository.ts';

export const StartFocusSessionCommand = 'StartFocusSession';
export const RecordInterruptionCommand = 'RecordInterruption';
export const CompleteFocusSessionCommand = 'CompleteFocusSession';
export const SetAttentionBudgetCommand = 'SetAttentionBudget';

export const CurrentFocusStateQuery = 'CurrentFocusState';
export const AttentionMetricsQuery = 'AttentionMetrics';
export const FocusSessionHistoryQuery = 'FocusSessionHistory';

export const AttentionEvents = {
    FocusSessionStarted: 'FocusSessionStarted',
    InterruptionRecorded: 'InterruptionRecorded',
    FocusSessionCompleted: 'FocusSessionCompleted',
    AttentionBudgetUpdated: 'AttentionBudgetUpdated'
} as const;

export interface FocusInterruption {
    id: string;
    source: string;
    severity: 'low' | 'medium' | 'high';
    timestamp: number;
}

export interface FocusSession {
    id: string;
    label: string;
    targetMinutes: number;
    mode: string;
    missionId?: string;
    status: 'active' | 'completed' | 'aborted';
    startedAt: number;
    endedAt?: number;
    interruptions: FocusInterruption[];
    completedNaturally?: boolean;
    note?: string;
}

export interface AttentionBudget {
    id: string;
    maxConcurrentCommitments: number;
    dailyDeepWorkTargetMinutes: number;
    updatedAt: number;
}

export interface AttentionStores {
    sessions: IRepository<FocusSession>;
    budgets: IRepository<AttentionBudget>;
}
