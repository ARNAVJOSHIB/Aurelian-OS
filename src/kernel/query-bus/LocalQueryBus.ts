// src/kernel/query-bus/LocalQueryBus.ts

import type { EngineId, EngineRegistry, Query, QueryBus, QueryResult } from '../interfaces/index.ts';
import { dispatchToEngine } from '../command-bus/LocalCommandBus.ts';
import { assertValidQuery } from '../validation/envelope.ts';

export interface RoutedQueryResult extends QueryResult {
    engineId?: EngineId;
    crashed?: boolean;
}

export class LocalQueryBus implements QueryBus {
    readonly #registry: EngineRegistry;

    constructor(registry: EngineRegistry) {
        this.#registry = registry;
    }

    execute(query: Query): Promise<RoutedQueryResult> {
        return dispatchToEngine<Query, QueryResult>(
            this.#registry,
            query,
            assertValidQuery,
            (e, q) => e.canHandleQuery(q),
            (e, q) => e.executeQuery(q),
            'query',
            {}
        );
    }
}
