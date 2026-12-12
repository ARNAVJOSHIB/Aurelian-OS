// src/engines/reflection/types.ts

import type { IRepository } from '../../storage/IRepository.ts';

export const RecordReflectionCommand = 'RecordReflection';
export const PromoteLessonToKnowledgeCommand = 'PromoteLessonToKnowledge';

export const ListReflectionsQuery = 'ListReflections';
export const ReflectionSummaryQuery = 'ReflectionSummary';

export const ReflectionEvents = {
    ReflectionRecorded: 'ReflectionRecorded',
    LessonPromotionRequested: 'LessonPromotionRequested'
} as const;

export const REFLECTION_PERIODS = ['session', 'daily', 'weekly', 'project'] as const;
export type ReflectionPeriod = (typeof REFLECTION_PERIODS)[number];

export interface Reflection {
    id: string;
    period: ReflectionPeriod;
    subjectTitle: string;
    expectedOutcome: string;
    actualOutcome: string;
    lessons: string[];
    subjectId?: string;
    missionId?: string;
    promotedLessonIndexes: number[];
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface ReflectionStores {
    reflections: IRepository<Reflection>;
}
