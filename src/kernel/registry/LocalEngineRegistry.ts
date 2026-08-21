// src/kernel/registry/LocalEngineRegistry.ts

import type { EngineRegistry, Engine, EngineId } from '../interfaces/index.ts';

export class LocalEngineRegistry implements EngineRegistry {
    private engines = new Map<EngineId, Engine>();

    register(engine: Engine): void {
        if (this.engines.has(engine.id)) {
            throw new Error(`Engine with ID ${engine.id} is already registered.`);
        }
        this.engines.set(engine.id, engine);
    }

    getEngine(id: EngineId): Engine | undefined {
        return this.engines.get(id);
    }

    getAllEngines(): Engine[] {
        return Array.from(this.engines.values());
    }
}
