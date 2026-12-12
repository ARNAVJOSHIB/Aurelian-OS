// src/kernel/registry/LocalEngineRegistry.ts

import type { Engine, EngineId, EngineRegistry } from '../interfaces/index.ts';
import { KeyedRegistry } from './KeyedRegistry.ts';

export class LocalEngineRegistry implements EngineRegistry {
    readonly #store: KeyedRegistry<Engine>;

    constructor(onUnregister?: (id: EngineId) => void) {
        this.#store = new KeyedRegistry<Engine>('Engine', onUnregister);
    }

    register(engine: Engine): void {
        this.#store.register(engine);
    }

    unregister(id: EngineId): boolean {
        return this.#store.unregister(id);
    }

    getEngine(id: EngineId): Engine | undefined {
        return this.#store.get(id);
    }

    /** Snapshot array so mid-dispatch registration changes cannot mutate iteration. */
    getAllEngines(): Engine[] {
        return this.#store.getAll();
    }

    has(id: EngineId): boolean {
        return this.#store.has(id);
    }

    get size(): number {
        return this.#store.size;
    }
}
