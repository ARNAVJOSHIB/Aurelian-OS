// src/kernel/query-bus/LocalQueryBus.ts

import type { QueryBus, Query, QueryResult, EngineRegistry } from '../interfaces/index.ts';

export class LocalQueryBus implements QueryBus {
    readonly #registry: EngineRegistry;

    constructor(registry: EngineRegistry) {
        this.#registry = registry;
    }

    async execute(query: Query): Promise<QueryResult> {
        const engines = this.#registry.getAllEngines();
        const handler = engines.find(e => e.canHandleQuery(query));

        if (!handler) {
            return {
                success: false,
                error: new Error(`No handler registered for query type: ${query.type}`)
            };
        }

        return await handler.executeQuery(query);
    }
}
