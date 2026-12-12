// src/tests/integration/playground.test.ts
//
// Keeps the playground engines honest. They are demonstration artifacts rather than
// product code, but they are the worked examples of the Engine contract, so a change
// that breaks them should fail the build rather than rot silently.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { EchoEngine } from '../../playground/engines/EchoEngine.ts';
import { FailureEngine } from '../../playground/engines/FailureEngine.ts';
import { SlowEngine } from '../../playground/engines/SlowEngine.ts';
import { makeCommand, makeQuery } from '../../testing/MockEngine.ts';

async function playground(): Promise<AurelianKernel> {
    const kernel = new AurelianKernel();
    kernel.registry.register(new EchoEngine());
    kernel.registry.register(new FailureEngine());
    kernel.registry.register(new SlowEngine());
    await kernel.boot();
    return kernel;
}

test('playground engines', async (t) => {
    await t.test('all three satisfy the Engine contract and boot cleanly', async () => {
        const kernel = await playground();
        assert.equal(kernel.state, 'Ready');
        assert.equal(kernel.registry.size, 3);
        await kernel.shutdown();
    });

    await t.test('echo returns its payload for both a command and a query', async () => {
        const kernel = await playground();

        const c = await kernel.commandBus.dispatch(makeCommand('EchoCommand', { message: 'hello' }));
        const q = await kernel.queryBus.execute(makeQuery('EchoQuery', { data: 'test' }));

        assert.deepEqual(c.output, { message: 'hello' });
        assert.deepEqual(q.output, { data: 'test' });
        await kernel.shutdown();
    });

    await t.test('a graceful failure and a hard crash are both contained', async () => {
        const kernel = await playground();

        const graceful = await kernel.commandBus.dispatch(makeCommand('FailCommand'));
        assert.equal(graceful.success, false);
        assert.match(graceful.error?.message ?? '', /graceful failure/);

        const crash = await kernel.commandBus.dispatch(makeCommand('FailHardCommand'));
        assert.equal(crash.success, false);
        assert.match(crash.error?.message ?? '', /hard crash/);

        // Only the crash counts against engine stability; both count as failed commands.
        const m = kernel.getMetrics();
        assert.equal(m.failedCommands, 2);
        assert.equal(m.engineFailures, 1);
        assert.equal(kernel.state, 'Ready');
        await kernel.shutdown();
    });

    await t.test('a throwing query is contained the same way', async () => {
        const kernel = await playground();
        const result = await kernel.queryBus.execute(makeQuery('FailQuery'));
        assert.equal(result.success, false);
        assert.equal(kernel.getMetrics().engineFailures, 1);
        await kernel.shutdown();
    });

    await t.test('a slow engine does not block dispatch to a fast one', async () => {
        const kernel = await playground();

        const slow = kernel.commandBus.dispatch(makeCommand('SlowCommand', { delay: 60 }));
        const fast = await kernel.commandBus.dispatch(makeCommand('EchoCommand', { message: 'quick' }));

        assert.deepEqual(fast.output, { message: 'quick' }, 'the fast command must not wait');
        assert.equal((await slow).success, true);
        await kernel.shutdown();
    });

    await t.test('an engine crashing on start pushes the kernel into SafeMode', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new EchoEngine());
        kernel.registry.register(new FailureEngine(true));

        await assert.rejects(() => kernel.boot(), /Simulated engine start failure/);
        assert.equal(kernel.state, 'SafeMode');
    });
});
