// src/kernel/command-bus/LocalCommandBus.ts

import { CommandBus, Command, CommandResult, EngineRegistry } from '../interfaces';

export class LocalCommandBus implements CommandBus {
    constructor(private registry: EngineRegistry) {}

    async dispatch(command: Command): Promise<CommandResult> {
        const engines = this.registry.getAllEngines();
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
