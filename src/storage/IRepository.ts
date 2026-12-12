// src/storage/IRepository.ts
// Domain-agnostic persistence & search boundary (ADR-002, ADR-004, SDD-002, SDD-005).

export interface IRepository<T extends { id: string }> {
    getById(id: string): Promise<T | null>;
    getAll(): Promise<T[]>;
    save(entity: T): Promise<void>;
    delete(id: string): Promise<boolean>;
}

export interface IndexedKnowledgeEntry {
    id: string;
    title: string;
    content: string;
    tags: readonly string[];
}

export interface SearchHit {
    id: string;
    title: string;
    rank: number;
}

export interface SearchIndex {
    upsert(entry: IndexedKnowledgeEntry): void;
    remove(id: string): void;
    search(query: string, limit?: number): SearchHit[];
}

/** Validates non-empty string id and returns a defensive clone so shared references cannot alias stored state. */
export function cloneValidEntity<T extends { id: string }>(entity: T): T {
    if (typeof entity.id !== 'string' || entity.id.trim().length === 0) {
        throw new Error('Repository entity must have a non-empty string id.');
    }
    return structuredClone(entity);
}
