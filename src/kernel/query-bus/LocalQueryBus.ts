// src/kernel/query-bus/LocalQueryBus.ts

import { QueryBus, Query, QueryResult, EngineRegistry } from '../interfaces';

export class LocalQueryBus implements QueryBus {
    constructor(private registry: EngineRegistry) {}

    async execute(query: Query): Promise<QueryResult> {
        const engines = this.registry.getAllEngines();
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
