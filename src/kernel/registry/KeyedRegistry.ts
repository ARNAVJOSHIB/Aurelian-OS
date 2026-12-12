// src/kernel/registry/KeyedRegistry.ts
// Shared deterministic registration map used by EngineRegistry and ServiceRegistry.

export class KeyedRegistry<T extends { id: string }> {
    readonly #items = new Map<string, T>();
    readonly #label: string;
    readonly #onUnregister?: (id: string) => void;

    constructor(label: string, onUnregister?: (id: string) => void) {
        this.#label = label;
        this.#onUnregister = onUnregister;
    }

    register(item: T): void {
        if (item === null || typeof item !== 'object') {
            throw new TypeError(`${this.#label} must be an object.`);
        }
        if (typeof item.id !== 'string' || item.id.trim().length === 0) {
            throw new TypeError(`${this.#label} must declare a non-empty string id.`);
        }
        if (this.#items.has(item.id)) {
            throw new Error(`${this.#label} with ID ${item.id} is already registered.`);
        }
        this.#items.set(item.id, item);
    }

    unregister(id: string): boolean {
        const removed = this.#items.delete(id);
        if (removed) this.#onUnregister?.(id);
        return removed;
    }

    get(id: string): T | undefined {
        return this.#items.get(id);
    }

    /** Returns an immutable snapshot array preserving registration order. */
    getAll(): T[] {
        return Array.from(this.#items.values());
    }

    has(id: string): boolean {
        return this.#items.has(id);
    }

    get size(): number {
        return this.#items.size;
    }
}
