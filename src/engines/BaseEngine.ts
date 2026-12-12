// src/engines/BaseEngine.ts
// Declarative Engine base adapter outside the Cognitive Kernel (ADR-005, SDD-005).
// Supplies handler maps, lifecycle defaults, and compact envelope/validation helpers.

import { randomUUID } from 'node:crypto';
import type { Command, CommandResult, Engine, Event, Query, QueryResult } from '../kernel/interfaces/index.ts';
import type { IRepository } from '../storage/IRepository.ts';
import { InMemoryRepository } from '../storage/InMemoryRepository.ts';

export type CommandHandler = (command: Command, payload: Record<string, unknown>) => Promise<CommandResult> | CommandResult;
export type QueryHandler = (query: Query, payload: Record<string, unknown>) => Promise<QueryResult> | QueryResult;

class EngineInputError extends Error {}

const asRecord = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};

export abstract class BaseEngine implements Engine {
    readonly id: string;
    readonly name: string;
    readonly version: string;

    readonly #commandHandlers = new Map<string, CommandHandler>();
    readonly #queryHandlers = new Map<string, QueryHandler>();

    protected constructor(id: string, name: string, version: string) {
        this.id = id;
        this.name = name;
        this.version = version;
    }

    async initialize(): Promise<void> {}
    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    protected handleCommand(type: string, handler: CommandHandler): void {
        this.#commandHandlers.set(type, handler);
    }

    protected handleQuery(type: string, handler: QueryHandler): void {
        this.#queryHandlers.set(type, handler);
    }

    protected registerCommand(type: string, handler: CommandHandler): void {
        this.handleCommand(type, handler);
    }

    protected registerQuery(type: string, handler: QueryHandler): void {
        this.handleQuery(type, handler);
    }

    canHandle(command: Command): boolean {
        return this.#commandHandlers.has(command.type);
    }

    async execute(command: Command): Promise<CommandResult> {
        const handler = this.#commandHandlers.get(command.type);
        if (!handler) {
            return this.fail(`Engine ${this.name} cannot handle command type ${command.type}`);
        }
        try {
            return await handler(command, asRecord(command.payload));
        } catch (err) {
            if (err instanceof EngineInputError) return this.fail(err);
            throw err;
        }
    }

    canHandleQuery(query: Query): boolean {
        return this.#queryHandlers.has(query.type);
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        const handler = this.#queryHandlers.get(query.type);
        if (!handler) {
            return this.qFail(`Engine ${this.name} cannot handle query type ${query.type}`);
        }
        try {
            return await handler(query, asRecord(query.payload));
        } catch (err) {
            if (err instanceof EngineInputError) return this.qFail(err);
            throw err;
        }
    }

    // -----------------------------------------------------------------------
    // Protected Engine Helpers
    // -----------------------------------------------------------------------

    protected ok<T>(events: Event[], output?: T): CommandResult<T> {
        return output !== undefined ? { success: true, events, output } : { success: true, events };
    }

    protected fail(err: string | Error): CommandResult {
        return { success: false, events: [], error: err instanceof Error ? err : new Error(err) };
    }

    protected qOk<T>(output: T): QueryResult<T> {
        return { success: true, output };
    }

    protected qFail(err: string | Error): QueryResult {
        return { success: false, error: err instanceof Error ? err : new Error(err) };
    }

    protected makeEvent(type: string, payload: unknown, correlationId?: string, timestamp = Date.now()): Event {
        const event: Event = { id: `evt-${randomUUID()}`, type, payload, timestamp };
        if (correlationId !== undefined) event.correlationId = correlationId;
        return event;
    }

    protected reqStr(payload: Record<string, unknown>, field: string, message?: string): string {
        const v = payload[field];
        if (typeof v !== 'string' || !v.trim()) {
            throw new EngineInputError(message ?? `${field} must be a non-empty string.`);
        }
        return v.trim();
    }

    protected optStr(payload: Record<string, unknown>, field: string): string | undefined {
        const v = payload[field];
        return typeof v === 'string' && v.trim() ? v.trim() : undefined;
    }

    protected oneOf<T extends string>(val: unknown, allowed: readonly T[], label: string, fallback?: T): T {
        if (val === undefined && fallback !== undefined) return fallback;
        if (typeof val === 'string' && allowed.includes(val as T)) return val as T;
        throw new EngineInputError(`Invalid ${label}. Expected one of: ${allowed.join(', ')}.`);
    }

    protected clamp01(n: unknown, fallback = 0.5): number {
        return typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
    }

    protected trimTags(val: unknown): string[] {
        return Array.isArray(val) ? val.map(String).map(s => s.trim()).filter(Boolean) : [];
    }

    protected ensureRepo<T extends { id: string }>(provided?: IRepository<T>): IRepository<T> {
        return provided ?? new InMemoryRepository<T>();
    }
}
