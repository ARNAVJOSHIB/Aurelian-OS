import type { Engine, Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces/index.ts';

export class SlowEngine implements Engine {
    readonly id = 'slow-engine-001';
    readonly name = 'Slow Engine';
    readonly version = '1.0.0';

    async initialize(): Promise<void> {}
    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    canHandle(command: Command): boolean {
        return command.type === 'SlowCommand';
    }

    async execute(command: Command): Promise<CommandResult> {
        const delayMs = (command.payload as { delay?: number })?.delay || 100;
        await new Promise(resolve => setTimeout(resolve, delayMs));
        return {
            success: true,
            events: [],
            output: `Finished after ${delayMs}ms`
        };
    }

    canHandleQuery(_query: Query): boolean {
        return false;
    }

    async executeQuery(_query: Query): Promise<QueryResult> {
        return { success: false, error: new Error('Not implemented') };
    }
}
