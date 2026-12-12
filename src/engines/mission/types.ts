// src/engines/mission/types.ts

import type { IRepository } from '../../storage/IRepository.ts';

export const CreateMissionCommand = 'CreateMission';
export const CreateProjectCommand = 'CreateProject';
export const CreateTaskCommand = 'CreateTask';
export const UpdateTaskStatusCommand = 'UpdateTaskStatus';
export const TransitionMissionLifecycleCommand = 'TransitionMissionLifecycle';

export const ListMissionsQuery = 'ListMissions';
export const GetMissionHierarchyQuery = 'GetMissionHierarchy';
export const ActiveCommitmentsQuery = 'ActiveCommitments';

export const MissionEvents = {
    MissionCreated: 'MissionCreated',
    ProjectCreated: 'ProjectCreated',
    TaskCreated: 'TaskCreated',
    TaskStatusUpdated: 'TaskStatusUpdated',
    MissionProgressUpdated: 'MissionProgressUpdated',
    MissionLifecycleChanged: 'MissionLifecycleChanged'
} as const;

export const LIFECYCLE_STATUSES = [
    'Draft',
    'Review',
    'Approved',
    'Active',
    'Deprecated',
    'Archived'
] as const;

export type EntityLifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

export const TASK_STATUSES = ['pending', 'in_progress', 'completed', 'deferred'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Mission {
    id: string;
    title: string;
    purpose: string;
    horizon: string;
    lifecycleStatus: EntityLifecycleStatus;
    progress: number;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface Project {
    id: string;
    missionId: string;
    title: string;
    outcomeCriterion: string;
    lifecycleStatus: EntityLifecycleStatus;
    progress: number;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface Task {
    id: string;
    projectId: string;
    missionId: string;
    title: string;
    status: TaskStatus;
    priority: 'low' | 'medium' | 'high';
    energyCost: 'low' | 'medium' | 'high';
    createdAt: number;
    updatedAt: number;
    completedAt?: number;
    version: number;
}

export interface MissionStores {
    missions: IRepository<Mission>;
    projects: IRepository<Project>;
    tasks: IRepository<Task>;
}
