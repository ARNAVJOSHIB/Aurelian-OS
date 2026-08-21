// src/kernel/core/AurelianKernel.ts

import * as crypto from 'node:crypto';
import type { Kernel, KernelState, CommandBus, QueryBus, EventBus, EngineRegistry, KernelMetrics } from '../interfaces/index.ts';
import { LocalCommandBus } from '../command-bus/LocalCommandBus.ts';
import { LocalQueryBus } from '../query-bus/LocalQueryBus.ts';
import { LocalEventBus } from '../event-bus/LocalEventBus.ts';
import { LocalEngineRegistry } from '../registry/LocalEngineRegistry.ts';

export class AurelianKernel implements Kernel {
    private _state: KernelState = 'Shutdown';
    private _bootTime: number | null = null;
    private _startTime: number = Date.now();
    
    // Internal buses
    private _internalCommandBus: LocalCommandBus;
    private _internalQueryBus: LocalQueryBus;
    private _internalEventBus = new LocalEventBus();
    
    // Public buses (wrapped for metrics)
    public readonly commandBus: CommandBus;
    public readonly queryBus: QueryBus;
    public readonly eventBus: EventBus;
    public readonly registry: EngineRegistry;

    // Metrics state
    private metrics = {
        commandsProcessed: 0,
        queriesProcessed: 0,
        eventsPublished: 0,
        failedCommands: 0,
        failedEvents: 0,
        engineFailures: 0,
        totalDispatchTime: 0,
        peakDispatchTime: 0
    };

    constructor() {
        this.registry = new LocalEngineRegistry();
        this._internalCommandBus = new LocalCommandBus(this.registry);
        this._internalQueryBus = new LocalQueryBus(this.registry);

        this.commandBus = {
            dispatch: async (command) => {
                const start = performance.now();
                try {
                    const result = await this._internalCommandBus.dispatch(command);
                    const duration = performance.now() - start;
                    this.recordDispatchMetrics(duration, result.success);
                    return result;
                } catch (error) {
                    this.recordDispatchMetrics(performance.now() - start, false);
                    throw error;
                }
            }
        };

        this.queryBus = {
            execute: async (query) => {
                // NOTE (debt, Phase 2): query latency is not yet recorded. `averageDispatchTime`
                // and `peakDispatchTime` describe commands only. Query timing fields are added
                // when kernel observability is rebuilt.
                try {
                    const result = await this._internalQueryBus.execute(query);
                    this.metrics.queriesProcessed++;
                    return result;
                } catch (error) {
                    this.metrics.queriesProcessed++;
                    throw error;
                }
            }
        };

        this.eventBus = {
            subscribe: (type, cb) => this._internalEventBus.subscribe(type, cb),
            publish: (event) => {
                this.metrics.eventsPublished++;
                this._internalEventBus.publish(event);
            }
        };
    }

    private recordDispatchMetrics(duration: number, success: boolean) {
        this.metrics.commandsProcessed++;
        if (!success) this.metrics.failedCommands++;
        
        this.metrics.totalDispatchTime += duration;
        if (duration > this.metrics.peakDispatchTime) {
            this.metrics.peakDispatchTime = duration;
        }
    }

    get state(): KernelState {
        return this._state;
    }

    private setState(newState: KernelState) {
        this._state = newState;
        this.eventBus.publish({
            id: crypto.randomUUID(),
            type: 'KernelStateChanged',
            payload: { state: newState },
            timestamp: Date.now()
        });
    }

    async boot(): Promise<void> {
        if (this._state !== 'Shutdown') {
            throw new Error('Kernel is already running or booting.');
        }

        this.setState('Booting');
        const bootStart = performance.now();

        this.setState('Configuring');
        this.setState('Registering');
        
        const engines = this.registry.getAllEngines();
        for (const engine of engines) {
            try {
                await engine.initialize();
                await engine.start();
            } catch (err) {
                this.metrics.engineFailures++;
                throw err;
            }
        }

        this._bootTime = performance.now() - bootStart;
        this.setState('Ready');
    }

    async shutdown(): Promise<void> {
        this.setState('Shutdown');
        
        const engines = this.registry.getAllEngines();
        for (const engine of engines) {
            try {
                await engine.stop();
                await engine.dispose();
            } catch (err) {
                this.metrics.engineFailures++;
            }
        }
    }

    getMetrics(): KernelMetrics {
        const mem = process.memoryUsage();
        const cpu = process.cpuUsage();
        
        return {
            state: this._state,
            version: 'Alpha 0.0.1',
            bootTime: this._bootTime,
            uptime: Date.now() - this._startTime,
            registeredEngines: this.registry.getAllEngines().length,
            registeredServices: 0, // Mocked for alpha
            commandsProcessed: this.metrics.commandsProcessed,
            queriesProcessed: this.metrics.queriesProcessed,
            eventsPublished: this.metrics.eventsPublished,
            failedCommands: this.metrics.failedCommands,
            failedEvents: this.metrics.failedEvents,
            engineFailures: this.metrics.engineFailures,
            averageDispatchTime: this.metrics.commandsProcessed > 0 
                ? this.metrics.totalDispatchTime / this.metrics.commandsProcessed 
                : 0,
            peakDispatchTime: this.metrics.peakDispatchTime,
            memoryUsage: {
                rss: mem.rss,
                heapTotal: mem.heapTotal,
                heapUsed: mem.heapUsed,
                external: mem.external
            },
            cpuTime: cpu.user + cpu.system
        };
    }
}
