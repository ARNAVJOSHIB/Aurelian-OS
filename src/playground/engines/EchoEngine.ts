import type { Engine, Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces/index.ts';

export class EchoEngine implements Engine {
    readonly id = 'echo-engine-001';
    readonly name = 'Echo Engine';
    readonly version = '1.0.0';

    async initialize(): Promise<void> {}
    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    canHandle(command: Command): boolean {
        return command.type === 'EchoCommand';
    }

    async execute(command: Command): Promise<CommandResult> {
        return {
            success: true,
            events: [],
            output: command.payload
        };
    }

    canHandleQuery(query: Query): boolean {
        return query.type === 'EchoQuery';
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        return {
            success: true,
            output: query.payload
        };
    }
}
