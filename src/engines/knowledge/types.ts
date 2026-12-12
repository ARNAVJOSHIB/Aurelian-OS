// src/engines/knowledge/types.ts

import type { IRepository, SearchIndex } from '../../storage/IRepository.ts';

export const AddKnowledgeItemCommand = 'AddKnowledgeItem';
export const UpdateKnowledgeItemCommand = 'UpdateKnowledgeItem';
export const LinkKnowledgeCommand = 'LinkKnowledge';

export const SearchKnowledgeQuery = 'SearchKnowledge';
export const GetKnowledgeGraphQuery = 'GetKnowledgeGraph';
export const GetKnowledgeItemQuery = 'GetKnowledgeItem';

export const KnowledgeEvents = {
    KnowledgeItemCreated: 'KnowledgeItemCreated',
    KnowledgeItemUpdated: 'KnowledgeItemUpdated',
    KnowledgeLinked: 'KnowledgeLinked'
} as const;

export const KNOWLEDGE_KINDS = ['fact', 'principle', 'heuristic', 'note', 'insight'] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

export const KNOWLEDGE_RELATIONS = [
    'supports',
    'contradicts',
    'refines',
    'applies_to',
    'derived_from'
] as const;
export type KnowledgeRelation = (typeof KNOWLEDGE_RELATIONS)[number];

export type KnowledgeLifecycle = 'Draft' | 'Review' | 'Approved' | 'Active' | 'Deprecated' | 'Archived';

export interface KnowledgeItem {
    id: string;
    title: string;
    kind: KnowledgeKind;
    content: string;
    tags: string[];
    confidence: number;
    lifecycleStatus: KnowledgeLifecycle;
    sourceId?: string;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface KnowledgeLink {
    id: string;
    fromId: string;
    toId: string;
    relation: KnowledgeRelation;
    rationale: string;
    strength: number;
    createdAt: number;
}

export interface KnowledgeStores {
    items: IRepository<KnowledgeItem>;
    links: IRepository<KnowledgeLink>;
    searchIndex?: SearchIndex;
}
