// src/kernel/command-bus/LocalCommandBus.ts

import type { Command, CommandBus, CommandResult, Engine, EngineId, EngineRegistry } from '../interfaces/index.ts';
import { assertValidCommand } from '../validation/envelope.ts';

export interface RoutedCommandResult extends CommandResult {
    engineId?: EngineId;
    /** True when the handler threw rather than returning a failure result. */
    crashed?: boolean;
}

export async function dispatchToEngine<
    TMsg extends { type: string },
    TRes extends { success: boolean; error?: Error }
>(
    registry: EngineRegistry,
    msg: TMsg,
    validate: (value: unknown) => asserts value is TMsg,
    canHandle: (engine: Engine, message: TMsg) => boolean,
    execute: (engine: Engine, message: TMsg) => Promise<TRes>,
    kind: 'command' | 'query',
    failBase: Partial<TRes>
): Promise<TRes & { engineId?: EngineId; crashed?: boolean }> {
    validate(msg);
    const handler = registry.getAllEngines().find(e => canHandle(e, msg));
    if (!handler) {
        return {
            ...failBase,
            success: false,
            error: new Error(`No handler registered for ${kind} type: ${msg.type}`)
        } as TRes & { engineId?: EngineId; crashed?: boolean };
    }

    // RFC-001 §11: isolate handler throws into graceful failure results.
    try {
        const result = await execute(handler, msg);
        return { ...result, engineId: handler.id };
    } catch (err) {
        return {
            ...failBase,
            success: false,
            error: err instanceof Error ? err : new Error(String(err)),
            engineId: handler.id,
            crashed: true
        } as TRes & { engineId?: EngineId; crashed?: boolean };
    }
}

export class LocalCommandBus implements CommandBus {
    readonly #registry: EngineRegistry;

    constructor(registry: EngineRegistry) {
        this.#registry = registry;
    }

    dispatch(command: Command): Promise<RoutedCommandResult> {
        return dispatchToEngine<Command, CommandResult>(
            this.#registry,
            command,
            assertValidCommand,
            (e, c) => e.canHandle(c),
            (e, c) => e.execute(c),
            'command',
            { events: [] }
        );
    }
}
