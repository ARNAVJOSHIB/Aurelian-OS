import test from 'node:test';
import assert from 'node:assert';
import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { EchoEngine } from '../../playground/engines/EchoEngine.ts';
import { FailureEngine } from '../../playground/engines/FailureEngine.ts';
import type { Command, Query, Event } from '../../kernel/interfaces/index.ts';

test('AURELIAN OS Alpha 0.0.1 - Kernel Architecture Validation', async (t) => {
    const kernel = new AurelianKernel();
    const echo = new EchoEngine();
    const failure = new FailureEngine();

    const generateMeta = () => ({
        correlationId: 'test-123',
        source: 'test-suite',
        createdAt: Date.now()
    });

    await t.test('Registry validates (Register Engine)', () => {
        kernel.registry.register(echo);
        kernel.registry.register(failure);
        assert.strictEqual(kernel.registry.getAllEngines().length, 2);
    });

    await t.test('Duplicate engine rejected', () => {
        assert.throws(() => {
            kernel.registry.register(echo);
        }, /already registered/);
    });

    await t.test('Kernel Boots', async () => {
        await kernel.boot();
        assert.strictEqual(kernel.state, 'Ready');
    });

    await t.test('Command dispatched', async () => {
        const cmd: Command = {
            id: 'cmd-1',
            type: 'EchoCommand',
            payload: { message: 'Hello Architecture' },
            metadata: generateMeta()
        };
        const result = await kernel.commandBus.dispatch(cmd);
        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.output, { message: 'Hello Architecture' });
    });

    await t.test('Query executed', async () => {
        const query: Query = {
            id: 'q-1',
            type: 'EchoQuery',
            payload: { data: 'test' },
            metadata: generateMeta()
        };
        const result = await kernel.queryBus.execute(query);
        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.output, { data: 'test' });
    });

    await t.test('Event published', () => {
        let eventReceived = false;
        kernel.eventBus.subscribe('TestEvent', (e: Event) => {
            eventReceived = true;
            assert.strictEqual(e.payload, 'payload');
        });
        kernel.eventBus.publish({
            id: 'e-1',
            type: 'TestEvent',
            payload: 'payload',
            timestamp: Date.now()
        });
        assert.strictEqual(eventReceived, true);
    });

    await t.test('Failure isolated', async () => {
        const cmd: Command = {
            id: 'cmd-fail',
            type: 'FailCommand',
            payload: {},
            metadata: generateMeta()
        };
        const result = await kernel.commandBus.dispatch(cmd);
        assert.strictEqual(result.success, false);
        assert.ok(result.error);
    });

    await t.test('Metrics preserved', () => {
        const metrics = kernel.getMetrics();
        assert.strictEqual(metrics.commandsProcessed, 2);
        assert.strictEqual(metrics.failedCommands, 1);
        assert.strictEqual(metrics.queriesProcessed, 1);
        // KernelStateChanged is fired 4 times during boot (Booting, Configuring, Registering, Ready)
        // Plus 1 manual TestEvent = 5
        assert.strictEqual(metrics.eventsPublished, 5); 
    });

    await t.test('Shutdown succeeds', async () => {
        await kernel.shutdown();
        assert.strictEqual(kernel.state, 'Shutdown');
    });

    await t.test('Restart succeeds', async () => {
        await kernel.boot();
        assert.strictEqual(kernel.state, 'Ready');
    });
});
