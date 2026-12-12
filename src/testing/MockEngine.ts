// src/testing/MockEngine.ts
//
// A first-class, configurable test double implementing the Engine contract.
//
// This is deliberately separate from `src/playground/engines/*`. The playground engines
// are fixed-behaviour demonstration artifacts; MockEngine is a controllable instrument
// for tests: every lifecycle call is recorded, every behaviour is injectable, and it
// can be made to fail in each distinct way an engine can fail.

import type {
    Engine,
    EngineId,
    Command,
    CommandResult,
    Query,
    QueryResult
} from '../kernel/interfaces/index.ts';

export interface MockEngineOptions {
    id?: EngineId;
    name?: string;
    version?: string;
    /** Command types this engine claims. `'*'` claims everything. */
    commandTypes?: readonly string[];
    queryTypes?: readonly string[];
    /** Throw during `initialize()`. */
    failOnInitialize?: boolean;
    /** Throw during `start()`. */
    failOnStart?: boolean;
    failOnStop?: boolean;
    failOnDispose?: boolean;
    /** Return `{success:false}` from `execute()` rather than succeeding. */
    failCommands?: boolean;
    /** Throw from `execute()`, simulating a crash rather than a handled failure. */
    crashCommands?: boolean;
    failQueries?: boolean;
    crashQueries?: boolean;
    /** Artificial latency in milliseconds applied to execute/executeQuery. */
    latencyMs?: number;
    /** Events the engine returns alongside a successful command result. */
    emitEvents?: CommandResult['events'];
}

export interface LifecycleLog {
    initialize: number;
    start: number;
    stop: number;
    dispose: number;
}

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

let sequence = 0;

export class MockEngine implements Engine {
    readonly id: EngineId;
    readonly name: string;
    readonly version: string;

    readonly #options: MockEngineOptions;

    /** Counts of each lifecycle call, for asserting the kernel drove the lifecycle correctly. */
    readonly lifecycle: LifecycleLog = { initialize: 0, start: 0, stop: 0, dispose: 0 };

    /** Every command this engine was asked to execute, in order. */
    readonly receivedCommands: Command[] = [];
    readonly receivedQueries: Query[] = [];

    constructor(options: MockEngineOptions = {}) {
        sequence += 1;
        this.#options = options;
        this.id = options.id ?? `mock-engine-${sequence}`;
        this.name = options.name ?? `Mock Engine ${sequence}`;
        this.version = options.version ?? '1.0.0';
    }

    async initialize(): Promise<void> {
        this.lifecycle.initialize += 1;
        if (this.#options.failOnInitialize) {
            throw new Error(`MockEngine ${this.id}: simulated initialize failure`);
        }
    }

    async start(): Promise<void> {
        this.lifecycle.start += 1;
        if (this.#options.failOnStart) {
            throw new Error(`MockEngine ${this.id}: simulated start failure`);
        }
    }

    async stop(): Promise<void> {
        this.lifecycle.stop += 1;
        if (this.#options.failOnStop) {
            throw new Error(`MockEngine ${this.id}: simulated stop failure`);
        }
    }

    async dispose(): Promise<void> {
        this.lifecycle.dispose += 1;
        if (this.#options.failOnDispose) {
            throw new Error(`MockEngine ${this.id}: simulated dispose failure`);
        }
    }

    #claims(types: readonly string[] | undefined, type: string): boolean {
        if (!types || types.length === 0) return false;
        return types.includes('*') || types.includes(type);
    }

    canHandle(command: Command): boolean {
        return this.#claims(this.#options.commandTypes, command.type);
    }

    async execute(command: Command): Promise<CommandResult> {
        this.receivedCommands.push(command);

        if (this.#options.latencyMs) await delay(this.#options.latencyMs);

        if (this.#options.crashCommands) {
            throw new Error(`MockEngine ${this.id}: simulated command crash`);
        }
        if (this.#options.failCommands) {
            return {
                success: false,
                events: [],
                error: new Error(`MockEngine ${this.id}: simulated command failure`)
            };
        }
        return {
            success: true,
            events: this.#options.emitEvents ?? [],
            output: command.payload
        };
    }

    canHandleQuery(query: Query): boolean {
        return this.#claims(this.#options.queryTypes, query.type);
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        this.receivedQueries.push(query);

        if (this.#options.latencyMs) await delay(this.#options.latencyMs);

        if (this.#options.crashQueries) {
            throw new Error(`MockEngine ${this.id}: simulated query crash`);
        }
        if (this.#options.failQueries) {
            return {
                success: false,
                error: new Error(`MockEngine ${this.id}: simulated query failure`)
            };
        }
        return { success: true, output: query.payload };
    }
}

/** Builds a valid command envelope. Keeps tests focused on behaviour, not boilerplate. */
export function makeCommand(type: string, payload: unknown = {}): Command {
    return {
        id: `cmd-${randomSuffix()}`,
        type,
        payload,
        metadata: {
            correlationId: `corr-${randomSuffix()}`,
            source: 'test',
            createdAt: Date.now()
        }
    };
}

export function makeQuery(type: string, payload: unknown = {}): Query {
    return {
        id: `qry-${randomSuffix()}`,
        type,
        payload,
        metadata: {
            correlationId: `corr-${randomSuffix()}`,
            source: 'test',
            createdAt: Date.now()
        }
    };
}

let suffix = 0;
function randomSuffix(): string {
    suffix += 1;
    return String(suffix);
}
