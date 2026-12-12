// src/tests/unit/command-queue.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel, KernelNotReadyError } from '../../kernel/core/AurelianKernel.ts';
import { AttentionCommandQueue } from '../../kernel/scheduling/AttentionCommandQueue.ts';
import { validateCommand } from '../../kernel/validation/envelope.ts';
import { MockEngine, makeCommand } from '../../testing/MockEngine.ts';

test('attention-governed command queue', async (t) => {
    await t.test('orders pending work by priority tier when concurrency is bounded', async () => {
        const queue = new AttentionCommandQueue();
        queue.setPolicy({ maxConcurrency: 1 });

        const order: string[] = [];
        const slowFirst = queue.enqueue('normal', async () => {
            await new Promise(r => setTimeout(r, 20));
            order.push('first-normal');
        });
        const bg = queue.enqueue('background', async () => {
            order.push('background');
        });
        const norm = queue.enqueue('normal', async () => {
            order.push('second-normal');
        });
        const crit = queue.enqueue('critical', async () => {
            order.push('critical');
        });
        const foc = queue.enqueue('focused', async () => {
            order.push('focused');
        });

        await Promise.all([slowFirst, bg, norm, crit, foc]);
        assert.deepEqual(order, ['first-normal', 'critical', 'focused', 'second-normal', 'background']);
    });

    await t.test('defers background commands during focus protection and drains when relaxed', async () => {
        const kernel = new AurelianKernel();
        const executed: string[] = [];
        const engine = new MockEngine({ id: 'w', commandTypes: ['*'] });
        const origExec = engine.execute.bind(engine);
        engine.execute = async cmd => {
            executed.push(String((cmd.payload as { label?: string })?.label ?? cmd.id));
            return origExec(cmd);
        };
        kernel.registry.register(engine);
        await kernel.boot();

        kernel.setAttentionPolicy({ deferBackground: true });

        const bgCmd = makeCommand('Work', { label: 'bg' });
        bgCmd.metadata.priority = 'background';
        const bgPromise = kernel.commandBus.dispatch(bgCmd);

        const focCmd = makeCommand('Work', { label: 'focused' });
        focCmd.metadata.priority = 'focused';
        await kernel.commandBus.dispatch(focCmd);

        assert.deepEqual(executed, ['focused'], 'background command must wait while focus protection is active');

        kernel.setAttentionPolicy({ deferBackground: false });
        await bgPromise;
        assert.deepEqual(executed, ['focused', 'bg']);
        await kernel.shutdown();
    });

    await t.test('cancels queued background commands cleanly on kernel shutdown', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'w', commandTypes: ['*'] }));
        await kernel.boot();
        kernel.setAttentionPolicy({ deferBackground: true });

        const bg = makeCommand('Work');
        bg.metadata.priority = 'background';
        const pending = kernel.commandBus.dispatch(bg);

        await kernel.shutdown();
        await assert.rejects(() => pending, KernelNotReadyError);
    });

    await t.test('validates metadata.priority at envelope boundary', () => {
        const bad = makeCommand('Work');
        (bad.metadata as unknown as Record<string, unknown>)['priority'] = 'urgent-now';
        const problems = validateCommand(bad);
        assert.ok(problems.some(p => p.includes('metadata.priority')));
    });
});
