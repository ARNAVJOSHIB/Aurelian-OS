// src/kernel/interfaces/index.ts

export type CommandId = string;
export type EventId = string;
export type EngineId = string;
export type CorrelationId = string;
export type CausationId = string;
export type QueryId = string;

export type KernelState = 'Booting' | 'Configuring' | 'Registering' | 'Ready' | 'Running' | 'Paused' | 'SafeMode' | 'Shutdown';

export interface CommandMetadata {
    correlationId: CorrelationId;
    causationId?: CausationId;
    source: string;
    createdAt: number;
}

export interface Command<T = unknown> {
    id: CommandId;
    type: string;
    payload: T;
    metadata: CommandMetadata;
}

export interface Event<T = unknown> {
    id: EventId;
    type: string;
    payload: T;
    timestamp: number;
}

export interface CommandResult<T = unknown> {
    success: boolean;
    events: Event[];
    output?: T;
    error?: Error;
}

export interface QueryMetadata {
    correlationId: CorrelationId;
    causationId?: CausationId;
    source: string;
    createdAt: number;
}

export interface Query<T = unknown> {
    id: QueryId;
    type: string;
    payload: T;
    metadata: QueryMetadata;
}

export interface QueryResult<T = unknown> {
    success: boolean;
    output?: T;
    error?: Error;
}

export interface KernelMetrics {
    state: KernelState;
    version: string;
    bootTime: number | null;
    uptime: number;
    registeredEngines: number;
    registeredServices: number;
    commandsProcessed: number;
    queriesProcessed: number;
    eventsPublished: number;
    failedCommands: number;
    failedEvents: number;
    engineFailures: number;
    averageDispatchTime: number;
    peakDispatchTime: number;
    memoryUsage: Record<string, number>;
    cpuTime: number;
}

export interface Engine {
    readonly id: EngineId;
    readonly name: string;
    readonly version: string;

    initialize(): Promise<void>;
    start(): Promise<void>;
    stop(): Promise<void>;
    dispose(): Promise<void>;

    canHandle(command: Command): boolean;
    execute(command: Command): Promise<CommandResult>;
    
    canHandleQuery(query: Query): boolean;
    executeQuery(query: Query): Promise<QueryResult>;
}

export interface CommandBus {
    dispatch(command: Command): Promise<CommandResult>;
}

export interface QueryBus {
    execute(query: Query): Promise<QueryResult>;
}

export interface EventBus {
    publish(event: Event): void;
    subscribe(eventType: string, callback: (event: Event) => void): void;
}

export interface EngineRegistry {
    register(engine: Engine): void;
    getEngine(id: EngineId): Engine | undefined;
    getAllEngines(): Engine[];
}

export interface Kernel {
    readonly state: KernelState;
    readonly commandBus: CommandBus;
    readonly queryBus: QueryBus;
    readonly eventBus: EventBus;
    readonly registry: EngineRegistry;

    boot(): Promise<void>;
    shutdown(): Promise<void>;
    getMetrics(): KernelMetrics;
}
