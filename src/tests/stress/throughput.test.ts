// src/tests/stress/throughput.test.ts
//
// Stress tests: sustained and concurrent load, asserting invariants rather than printing
// numbers. `src/playground/scenarios/stress.ts` remains as a human-readable demonstration,
// but correctness under load is asserted here so a regression fails the build.
//
// What load can break that a unit test cannot: accounting drift (counters that miss or
// double-count), state-machine leaks (stuck in Running), event ordering, and unbounded
// growth in the event bus.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { LocalEventBus } from '../../kernel/event-bus/LocalEventBus.ts';
import { KernelEvents } from '../../kernel/interfaces/index.ts';
import type { Event, KernelState } from '../../kernel/interfaces/index.ts';
import { MockEngine, makeCommand, makeQuery } from '../../testing/MockEngine.ts';

const LOAD = 5000;
const CONCURRENCY = 500;

async function kernelWith(options: Parameters<typeof buildEngine>[0] = {}): Promise<AurelianKernel> {
    const kernel = new AurelianKernel();
    kernel.registry.register(buildEngine(options));
    await kernel.boot();
    return kernel;
}

function buildEngine(options: { latencyMs?: number; failCommands?: boolean } = {}): MockEngine {
    const engine: ConstructorParameters<typeof MockEngine>[0] = {
        id: 'load',
        commandTypes: ['Work'],
        queryTypes: ['Ask']
    };
    if (options.latencyMs !== undefined) engine.latencyMs = options.latencyMs;
    if (options.failCommands !== undefined) engine.failCommands = options.failCommands;
    return new MockEngine(engine);
}

test('sustained load', async (t) => {
    await t.test(`${LOAD} sequential commands are all accounted for exactly once`, async () => {
        const kernel = await kernelWith();

        for (let i = 0; i < LOAD; i++) {
            const result = await kernel.commandBus.dispatch(makeCommand('Work', { n: i }));
            assert.equal(result.success, true);
        }

        const m = kernel.getMetrics();
        assert.equal(m.commandsProcessed, LOAD, 'no dispatch may be lost or double-counted');
        assert.equal(m.failedCommands, 0);
        assert.equal(m.engineFailures, 0);
        assert.equal(m.command.count, LOAD, 'latency samples must match dispatches');
        assert.ok(m.command.totalMs > 0);
        assert.ok(m.command.peakMs >= m.command.averageMs);
        assert.equal(kernel.state, 'Ready', 'the kernel must not be left in Running');
    });

    await t.test(`${LOAD} mixed commands and queries keep their counters separate`, async () => {
        const kernel = await kernelWith();

        for (let i = 0; i < LOAD; i++) {
            if (i % 2 === 0) await kernel.commandBus.dispatch(makeCommand('Work'));
            else await kernel.queryBus.execute(makeQuery('Ask'));
        }

        const m = kernel.getMetrics();
        assert.equal(m.commandsProcessed, LOAD / 2);
        assert.equal(m.queriesProcessed, LOAD / 2);
        assert.equal(m.command.count, LOAD / 2);
        assert.equal(m.query.count, LOAD / 2);
    });

    await t.test('sustained failure keeps the kernel alive and the accounting honest', async () => {
        const kernel = await kernelWith({ failCommands: true });

        for (let i = 0; i < 1000; i++) {
            assert.equal((await kernel.commandBus.dispatch(makeCommand('Work'))).success, false);
        }

        const m = kernel.getMetrics();
        assert.equal(m.commandsProcessed, 1000);
        assert.equal(m.failedCommands, 1000);
        assert.equal(m.engineFailures, 0, 'a handled failure is never an engine failure');
        assert.equal(kernel.state, 'Ready');
        assert.equal(kernel.getHealth().status, 'Unhealthy', 'and health must say so plainly');
    });
});

test('concurrent load', async (t) => {
    await t.test(`${CONCURRENCY} concurrent commands all resolve with their own payload`, async () => {
        const kernel = await kernelWith({ latencyMs: 1 });

        const results = await Promise.all(
            Array.from({ length: CONCURRENCY }, (_, i) =>
                kernel.commandBus.dispatch(makeCommand('Work', { n: i })))
        );

        assert.deepEqual(
            results.map(r => (r.output as { n: number }).n),
            Array.from({ length: CONCURRENCY }, (_, i) => i),
            'concurrency must not cross-contaminate results'
        );
        assert.equal(kernel.getMetrics().commandsProcessed, CONCURRENCY);
    });

    await t.test('concurrency does not leave the kernel stuck in Running', async () => {
        const kernel = await kernelWith({ latencyMs: 1 });
        const trail: KernelState[] = [];
        kernel.eventBus.subscribe(KernelEvents.StateChanged, e => {
            trail.push((e.payload as { next: KernelState }).next);
        });

        // Repeated bursts: each must open and close exactly one Running window, so the
        // in-flight counter has to be exact rather than merely non-negative.
        for (let burst = 0; burst < 5; burst++) {
            await Promise.all(
                Array.from({ length: 100 }, () => kernel.commandBus.dispatch(makeCommand('Work')))
            );
        }

        assert.deepEqual(trail, Array.from({ length: 5 }, () => ['Running', 'Ready'] as const).flat());
        assert.equal(kernel.state, 'Ready');
    });

    await t.test('interleaved commands and queries share one Running window', async () => {
        const kernel = await kernelWith({ latencyMs: 1 });
        const trail: KernelState[] = [];
        kernel.eventBus.subscribe(KernelEvents.StateChanged, e => {
            trail.push((e.payload as { next: KernelState }).next);
        });

        await Promise.all([
            ...Array.from({ length: 50 }, () => kernel.commandBus.dispatch(makeCommand('Work'))),
            ...Array.from({ length: 50 }, () => kernel.queryBus.execute(makeQuery('Ask')))
        ]);

        assert.deepEqual(trail, ['Running', 'Ready'], 'both transports share the same window');
    });

    await t.test('a mixture of success and crash under concurrency is contained', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'ok', commandTypes: ['Ok'], latencyMs: 1 }));
        kernel.registry.register(new MockEngine({
            id: 'boom', commandTypes: ['Boom'], crashCommands: true, latencyMs: 1
        }));
        await kernel.boot();

        const results = await Promise.all(
            Array.from({ length: 400 }, (_, i) =>
                kernel.commandBus.dispatch(makeCommand(i % 2 === 0 ? 'Ok' : 'Boom')))
        );

        assert.equal(results.filter(r => r.success).length, 200);
        assert.equal(results.filter(r => !r.success).length, 200);

        const m = kernel.getMetrics();
        assert.equal(m.engineFailures, 200);
        assert.equal(kernel.state, 'Ready', 'INV-006: modules fail independently');
        const health = kernel.getHealth();
        assert.equal(health.engines.find(e => e.id === 'ok')?.status, 'Healthy');
        assert.equal(health.engines.find(e => e.id === 'boom')?.status, 'Unhealthy');
    });

    await t.test('shutdown after heavy concurrent load completes cleanly', async () => {
        const kernel = await kernelWith({ latencyMs: 1 });
        await Promise.all(
            Array.from({ length: CONCURRENCY }, () => kernel.commandBus.dispatch(makeCommand('Work')))
        );

        await kernel.shutdown();
        assert.equal(kernel.state, 'Shutdown');
        await assert.rejects(() => kernel.commandBus.dispatch(makeCommand('Work')));
    });
});

test('event bus under load', async (t) => {
    await t.test('10000 events arrive in publication order', async () => {
        const kernel = await kernelWith();
        const seen: number[] = [];
        kernel.eventBus.subscribe('Tick', e => seen.push((e.payload as { n: number }).n));

        for (let i = 0; i < 10_000; i++) {
            kernel.eventBus.publish({ id: `e-${i}`, type: 'Tick', payload: { n: i }, timestamp: Date.now() });
        }

        assert.equal(seen.length, 10_000);
        assert.deepEqual(seen.slice(0, 3), [0, 1, 2]);
        assert.deepEqual(seen.slice(-3), [9997, 9998, 9999]);
        // Cheaper than a deep-equal over 10k entries, and a reordering would break it.
        assert.ok(seen.every((n, i) => n === i), 'ordering must hold across the whole run');
    });

    await t.test('subscriptions do not accumulate once unsubscribed', () => {
        // The event bus is the one component every other one talks to, so an unbounded
        // subscriber list here is a platform-wide leak.
        const bus = new LocalEventBus();
        for (let i = 0; i < 20_000; i++) {
            const off = bus.subscribe('Churn', () => {});
            off();
        }
        assert.equal(bus.subscriberCount('Churn'), 0);
    });

    await t.test('one persistently throwing subscriber never blocks the others', () => {
        const bus = new LocalEventBus();
        let good = 0;
        bus.subscribe('Tick', () => { throw new Error('always fails'); });
        bus.subscribe('Tick', () => { good += 1; });

        const event: Event = { id: 'e', type: 'Tick', payload: null, timestamp: Date.now() };
        for (let i = 0; i < 5000; i++) bus.publish(event);

        assert.equal(good, 5000);
        assert.equal(bus.deliveryFailures, 5000, 'every failure must be counted, not sampled');
    });

    await t.test('kernel event counters stay consistent with what subscribers observe', async () => {
        const kernel = await kernelWith();
        const before = kernel.getMetrics().eventsPublished;

        let observed = 0;
        kernel.eventBus.subscribe('Tick', () => { observed += 1; });
        for (let i = 0; i < 1000; i++) {
            kernel.eventBus.publish({ id: `e-${i}`, type: 'Tick', payload: null, timestamp: Date.now() });
        }

        assert.equal(observed, 1000);
        assert.equal(kernel.getMetrics().eventsPublished, before + 1000);
    });
});
