// src/kernel/command-bus/LocalCommandBus.ts

import type { CommandBus, Command, CommandResult, EngineRegistry } from '../interfaces/index.ts';

export class LocalCommandBus implements CommandBus {
    readonly #registry: EngineRegistry;

    constructor(registry: EngineRegistry) {
        this.#registry = registry;
    }

    async dispatch(command: Command): Promise<CommandResult> {
        const engines = this.#registry.getAllEngines();
        const handler = engines.find(e => e.canHandle(command));

        if (!handler) {
            return {
                success: false,
                events: [],
                error: new Error(`No handler registered for command type: ${command.type}`)
            };
        }

        return await handler.execute(command);
    }
}
