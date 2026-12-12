// src/storage/InMemoryRepository.ts
// In-memory repository with defensive cloning (AGENTS.md, SDD-002 §4.1).

import { cloneValidEntity } from './IRepository.ts';
import type { IRepository } from './IRepository.ts';

export class InMemoryRepository<T extends { id: string }> implements IRepository<T> {
    readonly #data = new Map<string, T>();

    async getById(id: string): Promise<T | null> {
        const entity = this.#data.get(id);
        return entity === undefined ? null : structuredClone(entity);
    }

    async getAll(): Promise<T[]> {
        return Array.from(this.#data.values(), entity => structuredClone(entity));
    }

    async save(entity: T): Promise<void> {
        const cloned = cloneValidEntity(entity);
        this.#data.set(cloned.id, cloned);
    }

    async delete(id: string): Promise<boolean> {
        return this.#data.delete(id);
    }

    get size(): number {
        return this.#data.size;
    }

    clear(): void {
        this.#data.clear();
    }
}
