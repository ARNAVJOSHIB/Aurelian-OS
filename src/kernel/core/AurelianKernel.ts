// src/kernel/core/AurelianKernel.ts
// Cognitive Kernel: orchestration only (lifecycle, routing, events, observability).
// Domain agnostic per AGENTS.md: must never reference domain subsystems or storage concrete classes.

import { randomUUID } from 'node:crypto';
import { memoryUsage, cpuUsage } from 'node:process';

import type {
    AttentionPolicy,
    Command,
    CommandBus,
    CommandPriority,
    Engine,
    EngineRegisteredPayload,
    EngineRegistry,
    EngineUnregisteredPayload,
    Event,
    EventBus,
    HealthStatus,
    IntentDispatchedPayload,
    Kernel,
    KernelHealth,
    KernelMetrics,
    KernelState,
    KernelStateChangedPayload,
    LatencyMetrics,
    PlatformService,
    Query,
    QueryBus,
    SafeModePayload,
    ServiceRegisteredPayload,
    ServiceRegistry,
    Unsubscribe
} from '../interfaces/index.ts';
import {
    CommandPriorities,
    HealthStatuses,
    KernelEvents,
    SAFE_MODE_ALLOWED_COMMANDS,
    SAFE_MODE_ALLOWED_QUERIES
} from '../interfaces/index.ts';

import { LocalCommandBus } from '../command-bus/LocalCommandBus.ts';
import type { RoutedCommandResult } from '../command-bus/LocalCommandBus.ts';
import { LocalQueryBus } from '../query-bus/LocalQueryBus.ts';
import type { RoutedQueryResult } from '../query-bus/LocalQueryBus.ts';
import { LocalEventBus } from '../event-bus/LocalEventBus.ts';
import { LocalEngineRegistry } from '../registry/LocalEngineRegistry.ts';
import { LocalServiceRegistry } from '../registry/LocalServiceRegistry.ts';
import { AttentionCommandQueue } from '../scheduling/AttentionCommandQueue.ts';
import { LifecycleStateMachine } from './LifecycleStateMachine.ts';
import { HealthMonitor } from './HealthMonitor.ts';
import { FailureLog } from '../diagnostics/FailureLog.ts';
import {
    VALID_PRIORITIES,
    assertValidCommand,
    assertValidQuery,
    isNonEmptyString,
    isPlainObject
} from '../validation/envelope.ts';

export const KERNEL_VERSION = '0.0.3';

const SAFE_COMMANDS = new Set<string>(SAFE_MODE_ALLOWED_COMMANDS);
const SAFE_QUERIES = new Set<string>(SAFE_MODE_ALLOWED_QUERIES);
const LIFECYCLE_METHODS = ['initialize', 'start', 'stop', 'dispose'] as const;
const ENGINE_METHODS = [...LIFECYCLE_METHODS, 'canHandle', 'execute', 'canHandleQuery', 'executeQuery'] as const;

/** Thrown when dispatch is attempted in a state that does not accept it (RM-001 §2). */
export class KernelNotReadyError extends Error {
    readonly state: KernelState;

    constructor(state: KernelState, what: string, detail?: string) {
        super(
            `Cannot dispatch ${what} while kernel is in state ${state}.` +
            (detail === undefined ? '' : ` ${detail}`)
        );
        this.name = 'KernelNotReadyError';
        this.state = state;
    }
}

interface LatencyAccumulator {
    count: number;
    totalMs: number;
    peakMs: number;
}

const newAccumulator = (): LatencyAccumulator => ({ count: 0, totalMs: 0, peakMs: 0 });
const summarise = (a: LatencyAccumulator): LatencyMetrics => ({
    count: a.count,
    averageMs: a.count > 0 ? a.totalMs / a.count : 0,
    peakMs: a.peakMs,
    totalMs: a.totalMs
});
const errMsg = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class AurelianKernel implements Kernel {
    readonly failures = new FailureLog();
    readonly #lifecycle = new LifecycleStateMachine('Shutdown', this.failures);
    readonly #health = new HealthMonitor();
    readonly #serviceHealth = new HealthMonitor();
    readonly #queue = new AttentionCommandQueue();

    #bootTime: number | null = null;
    readonly #startTime = Date.now();
    #inFlight = 0;
    #pauseRequested = false;
    readonly #pauseWaiters: Array<() => void> = [];
    #serviceBootOrder: string[] = [];

    readonly #internalCommandBus: LocalCommandBus;
    readonly #internalQueryBus: LocalQueryBus;
    readonly #internalEventBus = new LocalEventBus(this.failures);

    readonly commandBus: CommandBus;
    readonly queryBus: QueryBus;
    readonly eventBus: EventBus;
    readonly registry: EngineRegistry;
    readonly services: ServiceRegistry;

    readonly #counters = {
        commandsProcessed: 0,
        queriesProcessed: 0,
        eventsPublished: 0,
        failedCommands: 0,
        failedQueries: 0,
        engineFailures: 0,
        rejectedDispatches: 0
    };

    readonly #commandLatency = newAccumulator();
    readonly #queryLatency = newAccumulator();

    constructor() {
        this.registry = new LocalEngineRegistry(id => this.#health.untrack(id));
        this.services = new LocalServiceRegistry(id => this.#serviceHealth.untrack(id));
        this.#internalCommandBus = new LocalCommandBus(this.registry);
        this.#internalQueryBus = new LocalQueryBus(this.registry);

        this.#lifecycle.onTransition((previous, next) => {
            this.#emit(KernelEvents.StateChanged, { previous, next } satisfies KernelStateChangedPayload);
        });

        this.commandBus = {
            dispatch: async (command) => {
                const rawType = (command as { type?: unknown } | null)?.type;
                const cmdType = typeof rawType === 'string' ? rawType : '';
                this.#assertDispatchable('command', cmdType);

                const rawPriority = (command as { metadata?: { priority?: unknown } } | null)?.metadata?.priority;
                const priority: CommandPriority =
                    typeof rawPriority === 'string' && VALID_PRIORITIES.has(rawPriority)
                        ? (rawPriority as CommandPriority)
                        : CommandPriorities.Normal;

                let slotHeld = false;
                try {
                    if (this.#queue.canRunImmediately(priority)) {
                        this.#queue.enterDirect();
                        slotHeld = true;
                    } else {
                        await this.#queue.waitTurn(priority);
                        slotHeld = true;
                        this.#assertDispatchable('command', cmdType);
                    }

                    this.#enterRunning();
                    const start = performance.now();
                    try {
                        // Do not add an extra async wrapper here so pause() drain microtask ordering holds.
                        const result = await this.#executeCommandCore(command);
                        const duration = performance.now() - start;
                        this.#recordDispatchOutcome('command', duration, result);

                        if (result.engineId) {
                            for (const event of result.events) {
                                try {
                                    this.eventBus.publish(event);
                                } catch (err) {
                                    this.failures.record(`engine-event:${result.engineId}`, err);
                                }
                            }
                            this.#emit(
                                KernelEvents.IntentDispatched,
                                {
                                    commandId: command.id,
                                    commandType: command.type,
                                    engineId: result.engineId,
                                    durationMs: duration,
                                    success: result.success
                                } satisfies IntentDispatchedPayload,
                                command.metadata.correlationId
                            );
                        }
                        return result;
                    } catch (err) {
                        this.#recordDispatchFault('command', performance.now() - start);
                        throw err;
                    } finally {
                        this.#exitRunning();
                    }
                } finally {
                    if (slotHeld) this.#queue.exitDirect();
                }
            }
        };

        this.queryBus = {
            execute: async (query) => {
                const rawType = (query as { type?: unknown } | null)?.type;
                this.#assertDispatchable('query', typeof rawType === 'string' ? rawType : '');

                this.#enterRunning();
                const start = performance.now();
                try {
                    const result = await this.#executeQueryCore(query);
                    this.#recordDispatchOutcome('query', performance.now() - start, result);
                    return result;
                } catch (err) {
                    this.#recordDispatchFault('query', performance.now() - start);
                    throw err;
                } finally {
                    this.#exitRunning();
                }
            }
        };

        this.eventBus = {
            subscribe: (type: string, cb: (event: Event) => void): Unsubscribe =>
                this.#internalEventBus.subscribe(type, cb),
            publish: (event: Event): void => {
                this.#counters.eventsPublished += 1;
                this.#internalEventBus.publish(event);
            }
        };
    }

    // -----------------------------------------------------------------------
    // Dispatch & Built-In Kernel Handlers
    // -----------------------------------------------------------------------

    #executeCommandCore(command: Command): Promise<RoutedCommandResult> {
        assertValidCommand(command);
        switch (command.type) {
            case 'RegisterEngine':
                return this.#handleRegisterEngine(command);
            case 'UnregisterEngine':
                return this.#handleUnregisterEngine(command);
            case 'RecoveryShutdown':
                return this.#handleRecoveryShutdown();
            case 'BackupSnapshot':
            case 'VerifyIntegrity':
                if (this.registry.getAllEngines().some(e => e.canHandle(command))) {
                    return this.#internalCommandBus.dispatch(command);
                }
                return Promise.resolve(this.#handleSafeModeCommand(command.type));
            default:
                return this.#internalCommandBus.dispatch(command);
        }
    }

    #executeQueryCore(query: Query): Promise<RoutedQueryResult> {
        assertValidQuery(query);
        if (
            (query.type === 'KernelHealthQuery' || query.type === 'SafeModeDiagnostics') &&
            !this.registry.getAllEngines().some(e => e.canHandleQuery(query))
        ) {
            return Promise.resolve({
                success: true,
                output: query.type === 'KernelHealthQuery' ? this.getHealth() : this.#buildDiagnostics()
            });
        }
        return this.#internalQueryBus.execute(query);
    }

    #buildDiagnostics() {
        return {
            state: this.state,
            inSafeMode: this.state === 'SafeMode',
            health: this.getHealth(),
            metrics: this.getMetrics(),
            recentFailures: this.failures.recent(),
            allowedCommands: [...SAFE_MODE_ALLOWED_COMMANDS],
            allowedQueries: [...SAFE_MODE_ALLOWED_QUERIES]
        };
    }

    #handleSafeModeCommand(type: 'BackupSnapshot' | 'VerifyIntegrity'): RoutedCommandResult {
        if (type === 'BackupSnapshot') {
            return {
                success: true,
                events: [],
                output: {
                    capturedAt: Date.now(),
                    ...this.#buildDiagnostics(),
                    engines: this.registry.getAllEngines().map(e => ({ id: e.id, name: e.name, version: e.version })),
                    services: this.services.getAllServices().map(s => ({ id: s.id, name: s.name, version: s.version }))
                }
            };
        }
        const problems = [
            ...this.#validateAndOrderServices(this.services.getAllServices()).problems,
            ...this.#validateContracts(this.registry.getAllEngines(), ENGINE_METHODS, 'engine')
        ];
        return {
            success: true,
            events: [],
            output: {
                valid: problems.length === 0 && this.state !== 'SafeMode',
                state: this.state,
                problems,
                health: this.getHealth(),
                recentFailures: this.failures.recent()
            }
        };
    }

    async #handleRecoveryShutdown(): Promise<RoutedCommandResult> {
        await this.shutdown();
        return { success: true, events: [], output: { state: this.state, shutdownAt: Date.now() } };
    }

    async #handleRegisterEngine(command: Command): Promise<RoutedCommandResult> {
        const p = command.payload;
        const candidate = (isPlainObject(p) && 'engine' in p ? p['engine'] : p) as Engine;
        const problems = !isPlainObject(candidate)
            ? ['RegisterEngine requires an Engine payload']
            : [
                ...(isNonEmptyString(candidate.id) ? [] : ['engine id must be a non-empty string']),
                ...(isNonEmptyString(candidate.name) ? [] : ['engine name must be a non-empty string']),
                ...this.#validateContracts([candidate], ENGINE_METHODS, 'engine')
            ];
        if (problems.length > 0) {
            return { success: false, events: [], error: new Error(problems.join('; ')) };
        }
        if (this.registry.has(candidate.id)) {
            return { success: false, events: [], error: new Error(`Engine with ID ${candidate.id} is already registered.`) };
        }

        this.registry.register(candidate);
        const active = this.#lifecycle.state === 'Ready' || this.#lifecycle.state === 'Running';
        if (!active) {
            return { success: true, events: [], output: { engineId: candidate.id, registered: true, started: false } };
        }

        try {
            await candidate.initialize();
            await candidate.start();
            this.#health.recordSuccess(candidate.id);
        } catch (err) {
            this.#counters.engineFailures += 1;
            this.failures.record(`register:${candidate.id}`, err);
            this.registry.unregister(candidate.id);
            return { success: false, events: [], error: err instanceof Error ? err : new Error(errMsg(err)) };
        }

        const ev = this.#makeEvent(
            KernelEvents.EngineRegistered,
            { engineId: candidate.id, name: candidate.name, version: candidate.version } satisfies EngineRegisteredPayload,
            command.metadata.correlationId
        );
        this.eventBus.publish(ev);
        return { success: true, events: [ev], output: { engineId: candidate.id, registered: true, started: true } };
    }

    async #handleUnregisterEngine(command: Command): Promise<RoutedCommandResult> {
        const p = command.payload;
        const rawId = typeof p === 'string' ? p : isPlainObject(p) ? p['engineId'] ?? p['id'] : undefined;
        if (!isNonEmptyString(rawId)) {
            return { success: false, events: [], error: new Error('UnregisterEngine requires a non-empty engineId.') };
        }
        const engineId = rawId.trim();
        const engine = this.registry.getEngine(engineId);
        if (!engine) {
            return { success: false, events: [], error: new Error(`Engine "${engineId}" is not registered.`) };
        }

        if (this.#lifecycle.state === 'Ready' || this.#lifecycle.state === 'Running') {
            try {
                await engine.stop();
                await engine.dispose();
            } catch (err) {
                this.#counters.engineFailures += 1;
                this.failures.record(`unregister:${engineId}`, err);
            }
        }

        this.registry.unregister(engineId);
        const ev = this.#makeEvent(
            KernelEvents.EngineUnregistered,
            { engineId } satisfies EngineUnregisteredPayload,
            command.metadata.correlationId
        );
        this.eventBus.publish(ev);
        return { success: true, events: [ev], output: { engineId, unregistered: true } };
    }

    // -----------------------------------------------------------------------
    // Internals
    // -----------------------------------------------------------------------

    #record(acc: LatencyAccumulator, durationMs: number): void {
        acc.count += 1;
        acc.totalMs += durationMs;
        if (durationMs > acc.peakMs) acc.peakMs = durationMs;
    }

    #recordDispatchOutcome(
        kind: 'command' | 'query',
        durationMs: number,
        result: { success: boolean; engineId?: string; crashed?: boolean; error?: Error }
    ): void {
        const isCmd = kind === 'command';
        this.#record(isCmd ? this.#commandLatency : this.#queryLatency, durationMs);
        if (isCmd) this.#counters.commandsProcessed += 1;
        else this.#counters.queriesProcessed += 1;

        if (!result.success) {
            if (isCmd) this.#counters.failedCommands += 1;
            else this.#counters.failedQueries += 1;
        }
        if (result.crashed) this.#counters.engineFailures += 1;

        if (result.engineId) {
            if (result.success) this.#health.recordSuccess(result.engineId);
            else this.#health.recordFailure(result.engineId, result.error?.message);
        }
    }

    #recordDispatchFault(kind: 'command' | 'query', durationMs: number): void {
        const isCmd = kind === 'command';
        if (isCmd) {
            this.#counters.commandsProcessed += 1;
            this.#counters.failedCommands += 1;
            this.#record(this.#commandLatency, durationMs);
        } else {
            this.#counters.queriesProcessed += 1;
            this.#counters.failedQueries += 1;
            this.#record(this.#queryLatency, durationMs);
        }
    }

    #assertDispatchable(what: 'command' | 'query', type: string): void {
        if (this.#pauseRequested) {
            this.#counters.rejectedDispatches += 1;
            throw new KernelNotReadyError(
                this.#lifecycle.state,
                what,
                'A pause is pending; the kernel is draining in-flight work.'
            );
        }
        const state = this.#lifecycle.state;
        if (this.#lifecycle.canDispatch) return;
        if (state === 'SafeMode' && (what === 'command' ? SAFE_COMMANDS.has(type) : SAFE_QUERIES.has(type))) return;
        if (state === 'Shutdown' && what === 'command' && type === 'RegisterEngine') return;

        this.#counters.rejectedDispatches += 1;
        throw new KernelNotReadyError(state, what);
    }

    #releasePauseWaiters(): void {
        const waiters = this.#pauseWaiters.splice(0, this.#pauseWaiters.length);
        for (const resolve of waiters) resolve();
    }

    #makeEvent(type: string, payload: unknown, correlationId?: string): Event {
        const event: Event = { id: randomUUID(), type, payload, timestamp: Date.now() };
        if (correlationId !== undefined) event.correlationId = correlationId;
        return event;
    }

    #emit(type: string, payload: unknown, correlationId?: string): void {
        this.eventBus.publish(this.#makeEvent(type, payload, correlationId));
    }

    #enterRunning(): void {
        this.#inFlight += 1;
        if (this.#inFlight === 1 && this.#lifecycle.state === 'Ready') {
            this.#lifecycle.transitionTo('Running');
        }
    }

    #exitRunning(): void {
        if (this.#inFlight > 0) this.#inFlight -= 1;
        if (this.#inFlight === 0 && this.#lifecycle.state === 'Running') {
            this.#lifecycle.transitionTo('Ready');
            if (this.#pauseRequested) {
                this.#pauseRequested = false;
                this.#lifecycle.transitionTo('Paused');
                this.#releasePauseWaiters();
            }
        }
    }

    #enterSafeMode(reason: string, failedEngineId?: string): void {
        if (this.#lifecycle.canTransitionTo('SafeMode')) {
            this.#lifecycle.transitionTo('SafeMode');
        }
        this.#pauseRequested = false;
        this.#queue.cancelPending(new KernelNotReadyError('SafeMode', 'command', reason));
        this.#releasePauseWaiters();

        const payload: SafeModePayload = { reason };
        if (failedEngineId !== undefined) payload.failedEngineId = failedEngineId;
        this.#emit(KernelEvents.EnteredSafeMode, payload);
    }

    #validateContracts<T extends { id: string; version: string }>(
        items: readonly T[],
        methods: readonly string[],
        label: string
    ): string[] {
        const problems: string[] = [];
        for (const item of items) {
            const rec = item as unknown as Record<string, unknown>;
            for (const method of methods) {
                if (typeof rec[method] !== 'function') {
                    problems.push(`${label} ${item.id} does not implement ${method}()`);
                }
            }
            if (typeof item.version !== 'string' || item.version.trim().length === 0) {
                problems.push(`${label} ${item.id} does not declare a version`);
            }
        }
        return problems;
    }

    #validateAndOrderServices(services: readonly PlatformService[]): {
        ordered: PlatformService[];
        problems: string[];
    } {
        const problems = this.#validateContracts(services, LIFECYCLE_METHODS, 'service');
        const byId = new Map(services.map(s => [s.id, s]));

        for (const svc of services) {
            for (const dep of svc.dependencies ?? []) {
                if (!byId.has(dep)) {
                    problems.push(`service ${svc.id} requires missing service ${dep}`);
                }
            }
        }

        const ordered: PlatformService[] = [];
        const visitState = new Map<string, 'visiting' | 'visited'>();
        const visit = (svc: PlatformService): void => {
            const st = visitState.get(svc.id);
            if (st === 'visited') return;
            if (st === 'visiting') {
                problems.push(`cyclic service dependency involving ${svc.id}`);
                return;
            }
            visitState.set(svc.id, 'visiting');
            for (const depId of svc.dependencies ?? []) {
                const dep = byId.get(depId);
                if (dep) visit(dep);
            }
            visitState.set(svc.id, 'visited');
            ordered.push(svc);
        };
        for (const svc of services) visit(svc);

        return { ordered, problems };
    }

    // -----------------------------------------------------------------------
    // Public Lifecycle & Observability
    // -----------------------------------------------------------------------

    get state(): KernelState {
        return this.#lifecycle.state;
    }

    setAttentionPolicy(policy: Partial<AttentionPolicy>): void {
        this.#queue.setPolicy(policy);
    }

    getAttentionPolicy(): AttentionPolicy {
        return this.#queue.getPolicy();
    }

    async boot(): Promise<void> {
        if (this.#lifecycle.state !== 'Shutdown') {
            throw new Error(
                `Kernel can only boot from Shutdown; current state is ${this.#lifecycle.state}.`
            );
        }

        const bootStart = performance.now();
        this.#lifecycle.transitionTo('Booting');
        this.#lifecycle.transitionTo('Configuring');
        this.#lifecycle.transitionTo('Registering');

        const { ordered: services, problems: svcProblems } = this.#validateAndOrderServices(
            this.services.getAllServices()
        );
        if (svcProblems.length > 0) {
            this.#enterSafeMode(`Validation failed: ${svcProblems.join('; ')}`);
            throw new Error(`Kernel validation failed: ${svcProblems.join('; ')}`);
        }
        this.#serviceBootOrder = services.map(s => s.id);

        for (const service of services) {
            try {
                await service.initialize();
                await service.start();
                this.#serviceHealth.recordSuccess(service.id);
                this.#emit(KernelEvents.ServiceRegistered, {
                    serviceId: service.id,
                    name: service.name,
                    version: service.version
                } satisfies ServiceRegisteredPayload);
            } catch (err) {
                this.#serviceHealth.recordFailure(service.id, errMsg(err));
                this.failures.record(`boot:service:${service.id}`, err);
                this.#enterSafeMode(`Service ${service.id} failed to start: ${errMsg(err)}`, service.id);
                throw err;
            }
        }

        const engines = this.registry.getAllEngines();
        for (const engine of engines) {
            try {
                await engine.initialize();
                await engine.start();
                this.#health.recordSuccess(engine.id);
                this.#emit(KernelEvents.EngineRegistered, {
                    engineId: engine.id,
                    name: engine.name,
                    version: engine.version
                } satisfies EngineRegisteredPayload);
            } catch (err) {
                this.#counters.engineFailures += 1;
                this.#health.recordFailure(engine.id, errMsg(err));
                this.failures.record(`boot:${engine.id}`, err);
                this.#enterSafeMode(`Engine ${engine.id} failed to start: ${errMsg(err)}`, engine.id);
                throw err;
            }
        }

        this.#lifecycle.transitionTo('Validating');
        const engineProblems = this.#validateContracts(engines, ENGINE_METHODS, 'engine');
        if (engineProblems.length > 0) {
            this.#enterSafeMode(`Validation failed: ${engineProblems.join('; ')}`);
            throw new Error(`Kernel validation failed: ${engineProblems.join('; ')}`);
        }

        this.#bootTime = performance.now() - bootStart;
        this.#lifecycle.transitionTo('Ready');
        this.#emit(KernelEvents.Booted, {
            bootTimeMs: this.#bootTime,
            engines: engines.length,
            services: services.length
        });
    }

    async pause(): Promise<void> {
        if (this.#lifecycle.state === 'Paused') return;
        if (this.#lifecycle.state === 'Running') {
            this.#pauseRequested = true;
            await new Promise<void>(resolve => { this.#pauseWaiters.push(resolve); });
            return;
        }
        if (!this.#lifecycle.canTransitionTo('Paused')) {
            throw new Error(`Cannot pause from state ${this.#lifecycle.state}.`);
        }
        this.#lifecycle.transitionTo('Paused');
    }

    async resume(): Promise<void> {
        if (this.#lifecycle.state === 'Ready') return;
        if (this.#lifecycle.state !== 'Paused') {
            throw new Error(`Cannot resume from state ${this.#lifecycle.state}.`);
        }
        this.#lifecycle.transitionTo('Ready');
    }

    async shutdown(): Promise<void> {
        if (this.#lifecycle.state === 'Shutdown') return;

        this.#queue.cancelPending(
            new KernelNotReadyError('Shutdown', 'command', 'Kernel shut down while command was queued.')
        );

        for (const engine of this.registry.getAllEngines()) {
            try {
                await engine.stop();
                await engine.dispose();
            } catch (err) {
                this.#counters.engineFailures += 1;
                this.#health.recordFailure(engine.id, errMsg(err));
                this.failures.record(`shutdown:${engine.id}`, err);
            }
        }

        const allServices = this.services.getAllServices();
        const byId = new Map(allServices.map(s => [s.id, s]));
        const seen = new Set<string>();
        const orderedStop: PlatformService[] = [];
        for (const id of [...this.#serviceBootOrder].reverse()) {
            const svc = byId.get(id);
            if (svc) { orderedStop.push(svc); seen.add(id); }
        }
        for (const svc of [...allServices].reverse()) {
            if (!seen.has(svc.id)) orderedStop.push(svc);
        }

        for (const service of orderedStop) {
            try {
                await service.stop();
                await service.dispose();
            } catch (err) {
                this.#serviceHealth.recordFailure(service.id, errMsg(err));
                this.failures.record(`shutdown:service:${service.id}`, err);
            }
        }

        this.#inFlight = 0;
        this.#pauseRequested = false;
        this.#lifecycle.transitionTo('Shutdown');
        this.#releasePauseWaiters();
        this.#emit(KernelEvents.Shutdown, { uptimeMs: Date.now() - this.#startTime });
    }

    getMetrics(): KernelMetrics {
        const mem = memoryUsage();
        const cpu = cpuUsage();
        const command = summarise(this.#commandLatency);
        const query = summarise(this.#queryLatency);

        return {
            state: this.#lifecycle.state,
            version: KERNEL_VERSION,
            bootTime: this.#bootTime,
            uptime: Date.now() - this.#startTime,
            registeredEngines: this.registry.size,
            registeredServices: this.services.size,
            commandsProcessed: this.#counters.commandsProcessed,
            queriesProcessed: this.#counters.queriesProcessed,
            eventsPublished: this.#counters.eventsPublished,
            failedCommands: this.#counters.failedCommands,
            failedQueries: this.#counters.failedQueries,
            failedEvents: this.#internalEventBus.deliveryFailures,
            engineFailures: this.#counters.engineFailures,
            rejectedDispatches: this.#counters.rejectedDispatches,
            isolatedFailures: this.failures.total,
            command,
            query,
            averageDispatchTime: command.averageMs,
            peakDispatchTime: command.peakMs,
            memoryUsage: {
                rss: mem.rss,
                heapTotal: mem.heapTotal,
                heapUsed: mem.heapUsed,
                external: mem.external
            },
            cpuTime: cpu.user + cpu.system
        };
    }

    getHealth(): KernelHealth {
        const engines = this.#health.allComponentHealth();
        const services = this.#serviceHealth.allComponentHealth();

        const combine = (a: HealthStatus, b: HealthStatus): HealthStatus => {
            const statuses = [a, b].filter(s => s !== HealthStatuses.Unknown);
            if (statuses.length === 0) return HealthStatuses.Unknown;
            if (statuses.includes(HealthStatuses.Unhealthy)) return HealthStatuses.Unhealthy;
            if (statuses.includes(HealthStatuses.Degraded)) return HealthStatuses.Degraded;
            return HealthStatuses.Healthy;
        };

        const status =
            this.#lifecycle.state === 'SafeMode'
                ? HealthStatuses.Unhealthy
                : combine(this.#health.aggregateStatus(), this.#serviceHealth.aggregateStatus());

        const health: KernelHealth = {
            status,
            state: this.#lifecycle.state,
            engines,
            checkedAt: Date.now()
        };
        if (services.length > 0) health.services = services;
        return health;
    }
}
