// src/engines/context/types.ts

import type { IRepository } from '../../storage/IRepository.ts';

export const SetOperatingModeCommand = 'SetOperatingMode';
export const SetActiveFocusCommand = 'SetActiveFocus';
export const PushWorkingMemoryCommand = 'PushWorkingMemory';

export const CurrentCognitiveContextQuery = 'CurrentCognitiveContext';
export const WorkingMemorySnapshotQuery = 'WorkingMemorySnapshot';

export const ContextEvents = {
    OperatingModeChanged: 'OperatingModeChanged',
    CognitiveContextUpdated: 'CognitiveContextUpdated',
    WorkingMemoryUpdated: 'WorkingMemoryUpdated'
} as const;

export const OPERATING_MODES = [
    'Normal',
    'Deep Work',
    'Learning',
    'Recovery',
    'Planning',
    'Reflection',
    'Focus Mode',
    'Offline Mode'
] as const;

export type OperatingMode = (typeof OPERATING_MODES)[number];

export interface WorkingMemoryEntry {
    key: string;
    value: unknown;
    updatedAt: number;
    expiresAt?: number;
}

export interface CognitiveContextRecord {
    id: string;
    operatingMode: OperatingMode;
    activeFocus: string | null;
    activeMissionId?: string;
    activeProjectId?: string;
    workingMemory: Record<string, WorkingMemoryEntry>;
    updatedAt: number;
}

export interface ContextStores {
    contexts: IRepository<CognitiveContextRecord>;
}
