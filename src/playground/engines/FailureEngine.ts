import type { Engine, Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces/index.ts';

export class FailureEngine implements Engine {
    readonly id = 'failure-engine-001';
    readonly name = 'Failure Engine';
    readonly version = '1.0.0';

    private crashOnStart = false;

    constructor(crashOnStart = false) {
        this.crashOnStart = crashOnStart;
    }

    async initialize(): Promise<void> {}
    async start(): Promise<void> {
        if (this.crashOnStart) {
            throw new Error('Simulated engine start failure');
        }
    }
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    canHandle(command: Command): boolean {
        return command.type.startsWith('Fail');
    }

    async execute(command: Command): Promise<CommandResult> {
        if (command.type === 'FailHardCommand') {
            throw new Error('Simulated hard crash during command execution');
        }
        return {
            success: false,
            events: [],
            error: new Error('Simulated graceful failure')
        };
    }

    canHandleQuery(query: Query): boolean {
        return query.type === 'FailQuery';
    }

    async executeQuery(_query: Query): Promise<QueryResult> {
        throw new Error('Simulated query failure');
    }
}
