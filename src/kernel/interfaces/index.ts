// src/kernel/interfaces/index.ts
//
// The complete orchestration boundary of the Cognitive Kernel.
// Per SDD-001 §3 this module imports nothing, so the entire contract surface
// can be read in one file and no implementation detail can leak into it.

export type CommandId = string;
export type EventId = string;
export type EngineId = string;
export type ServiceId = string;
export type CorrelationId = string;
export type CausationId = string;
export type QueryId = string;

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/**
 * Runtime states, per RM-001 §2.
 *
 * Declared as a const object plus a derived union rather than a TypeScript
 * `enum`, because ADR-004 forbids non-erasable syntax. The object gives us a
 * runtime-iterable list of states; the union gives us exhaustiveness checking.
 */
export const KernelStates = {
    Shutdown: 'Shutdown',
    Booting: 'Booting',
    Configuring: 'Configuring',
    Registering: 'Registering',
    Validating: 'Validating',
    Ready: 'Ready',
    Running: 'Running',
    Paused: 'Paused',
    SafeMode: 'SafeMode'
} as const;

export type KernelState = (typeof KernelStates)[keyof typeof KernelStates];

/**
 * The legal transition graph, per RM-001 §3.1.
 *
 * This is data rather than a `switch` so that the runtime can answer
 * "is this transition legal?" without duplicating the rule, and so the
 * specification and the guard cannot drift apart.
 */
export const LEGAL_TRANSITIONS: Readonly<Record<KernelState, readonly KernelState[]>> = {
    Shutdown: ['Booting'],
    Booting: ['Configuring', 'SafeMode', 'Shutdown'],
    Configuring: ['Registering', 'SafeMode', 'Shutdown'],
    Registering: ['Validating', 'SafeMode', 'Shutdown'],
    Validating: ['Ready', 'SafeMode', 'Shutdown'],
    Ready: ['Running', 'Paused', 'SafeMode', 'Shutdown'],
    Running: ['Ready', 'SafeMode', 'Shutdown'],
    Paused: ['Ready', 'Shutdown'],
    SafeMode: ['Shutdown']
} as const;

/** States in which the kernel will accept command and query dispatch. */
export const DISPATCHABLE_STATES: readonly KernelState[] = ['Ready', 'Running'] as const;

export const SAFE_MODE_ALLOWED_COMMANDS = [
    'BackupSnapshot',
    'VerifyIntegrity',
    'RecoveryShutdown'
] as const;

export const SAFE_MODE_ALLOWED_QUERIES = [
    'KernelHealthQuery',
    'SafeModeDiagnostics'
] as const;

// ---------------------------------------------------------------------------
// Messaging primitives (RFC-001 §7)
// ---------------------------------------------------------------------------

export const CommandPriorities = {
    Critical: 'critical',
    Focused: 'focused',
    Normal: 'normal',
    Background: 'background'
} as const;

export type CommandPriority = (typeof CommandPriorities)[keyof typeof CommandPriorities];

export interface AttentionPolicy {
    /** When true, background commands wait until focus protection relaxes. */
    deferBackground: boolean;
    /** Optional maximum concurrent dispatches; undefined or Infinity means unbounded. */
    maxConcurrency?: number;
}

export interface CommandMetadata {
    correlationId: CorrelationId;
    causationId?: CausationId;
    source: string;
    createdAt: number;
    priority?: CommandPriority;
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
    /** Links an event back to the command or query that produced it, when one exists. */
    correlationId?: CorrelationId;
}

export interface CommandResult<T = unknown> {
    success: boolean;
    events: Event[];
    output?: T;
    error?: Error;
}

export type QueryMetadata = CommandMetadata;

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

// ---------------------------------------------------------------------------
// Kernel event vocabulary (RM-001 §5)
// ---------------------------------------------------------------------------

export const KernelEvents = {
    /** §5.1 normative lifecycle events. */
    Booted: 'KernelBooted',
    ServiceRegistered: 'ServiceRegistered',
    EngineRegistered: 'EngineRegistered',
    EngineUnregistered: 'EngineUnregistered',
    IntentDispatched: 'IntentDispatched',
    Shutdown: 'KernelShutdown',
    EnteredSafeMode: 'KernelEnteredSafeMode',
    /** §5.2 general observability signal, emitted on every transition. */
    StateChanged: 'KernelStateChanged'
} as const;

export type KernelEventType = (typeof KernelEvents)[keyof typeof KernelEvents];

export interface KernelStateChangedPayload {
    previous: KernelState;
    next: KernelState;
}

export interface ServiceRegisteredPayload {
    serviceId: ServiceId;
    name: string;
    version: string;
}

export interface EngineRegisteredPayload {
    engineId: EngineId;
    name: string;
    version: string;
}

export interface EngineUnregisteredPayload {
    engineId: EngineId;
}

export interface IntentDispatchedPayload {
    commandId: CommandId;
    commandType: string;
    engineId: EngineId;
    durationMs: number;
    success: boolean;
}

export interface SafeModePayload {
    reason: string;
    failedEngineId?: EngineId;
}

// ---------------------------------------------------------------------------
// Engines
// ---------------------------------------------------------------------------

export interface PlatformService {
    readonly id: ServiceId;
    readonly name: string;
    readonly version: string;
    readonly dependencies?: readonly ServiceId[];

    initialize(): Promise<void>;
    start(): Promise<void>;
    stop(): Promise<void>;
    dispose(): Promise<void>;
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

// ---------------------------------------------------------------------------
// Health (RFC-001 §4 "monitor component health", §12 observability)
// ---------------------------------------------------------------------------

export const HealthStatuses = {
    Healthy: 'Healthy',
    Degraded: 'Degraded',
    Unhealthy: 'Unhealthy',
    Unknown: 'Unknown'
} as const;

export type HealthStatus = (typeof HealthStatuses)[keyof typeof HealthStatuses];

export interface ComponentHealth {
    id: string;
    status: HealthStatus;
    /** Consecutive failures observed since the last success. */
    consecutiveFailures: number;
    totalFailures: number;
    lastFailureAt: number | null;
    detail?: string;
}

export interface KernelHealth {
    status: HealthStatus;
    state: KernelState;
    engines: ComponentHealth[];
    services?: ComponentHealth[];
    checkedAt: number;
}

// ---------------------------------------------------------------------------
// Metrics (RFC-001 §12)
// ---------------------------------------------------------------------------

/** Latency summary for one dispatch channel. */
export interface LatencyMetrics {
    count: number;
    averageMs: number;
    peakMs: number;
    /** Total observed latency, retained so averages stay exact under merge. */
    totalMs: number;
}

/**
 * Process memory at the moment metrics were assembled, in bytes.
 *
 * Declared as a named shape rather than `Record<string, number>` so consumers get the
 * four fields the kernel actually reports instead of an open map where every read is
 * possibly-undefined.
 */
export interface MemoryMetrics {
    rss: number;
    heapTotal: number;
    heapUsed: number;
    external: number;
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
    failedQueries: number;
    failedEvents: number;
    engineFailures: number;
    rejectedDispatches: number;
    /**
     * Total failures the kernel isolated rather than propagated, across every source
     * (event delivery, lifecycle listeners, engine boot and shutdown). A non-zero value
     * here with everything else green means something is broken quietly.
     */
    isolatedFailures: number;
    /** Command dispatch latency. */
    command: LatencyMetrics;
    /** Query dispatch latency. Previously unmeasured; see ADR-004 §9. */
    query: LatencyMetrics;
    /**
     * Retained for backward compatibility with the Alpha 0.0.1 metric surface.
     * Both describe commands only. Prefer `command.averageMs` / `command.peakMs`.
     */
    averageDispatchTime: number;
    peakDispatchTime: number;
    memoryUsage: MemoryMetrics;
    cpuTime: number;
}

// ---------------------------------------------------------------------------
// Transports (RFC-001 §7)
// ---------------------------------------------------------------------------

export interface CommandBus {
    dispatch(command: Command): Promise<CommandResult>;
}

export interface QueryBus {
    execute(query: Query): Promise<QueryResult>;
}

export type Unsubscribe = () => void;

export interface EventBus {
    publish(event: Event): void;
    /** Returns a function that removes the subscription. */
    subscribe(eventType: string, callback: (event: Event) => void): Unsubscribe;
}

export interface EngineRegistry {
    register(engine: Engine): void;
    unregister(id: EngineId): boolean;
    getEngine(id: EngineId): Engine | undefined;
    getAllEngines(): Engine[];
    has(id: EngineId): boolean;
    readonly size: number;
}

export interface ServiceRegistry {
    register(service: PlatformService): void;
    unregister(id: ServiceId): boolean;
    getService(id: ServiceId): PlatformService | undefined;
    getAllServices(): PlatformService[];
    has(id: ServiceId): boolean;
    readonly size: number;
}

export interface Kernel {
    readonly state: KernelState;
    readonly commandBus: CommandBus;
    readonly queryBus: QueryBus;
    readonly eventBus: EventBus;
    readonly registry: EngineRegistry;
    readonly services: ServiceRegistry;

    boot(): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    shutdown(): Promise<void>;
    setAttentionPolicy(policy: Partial<AttentionPolicy>): void;
    getAttentionPolicy(): AttentionPolicy;
    getMetrics(): KernelMetrics;
    getHealth(): KernelHealth;
}
