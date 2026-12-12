// src/tests/integration/kernel.test.ts
//
// End-to-end kernel behaviour: the lifecycle of RM-001 §3, the event vocabulary of
// RM-001 §5, failure containment per RFC-001 §11, and the observability surface of §12.
//
// Replaces the Alpha 0.0.1 `unit/kernel.test.ts`, which asserted a fixed total event
// count and so encoded the old, incomplete boot sequence as a requirement.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel, KernelNotReadyError, KERNEL_VERSION } from '../../kernel/core/AurelianKernel.ts';
import { KernelEvents } from '../../kernel/interfaces/index.ts';
import type { Engine, Event, KernelState } from '../../kernel/interfaces/index.ts';
import { MockEngine, makeCommand, makeQuery } from '../../testing/MockEngine.ts';

/** Records every event the kernel publishes, in order. */
function recorder(kernel: AurelianKernel, types: readonly string[]): Event[] {
    const seen: Event[] = [];
    for (const type of types) kernel.eventBus.subscribe(type, e => seen.push(e));
    return seen;
}

function stateTrail(kernel: AurelianKernel): KernelState[] {
    const trail: KernelState[] = [];
    kernel.eventBus.subscribe(KernelEvents.StateChanged, e => {
        trail.push((e.payload as { next: KernelState }).next);
    });
    return trail;
}

test('kernel boot sequence', async (t) => {
    await t.test('walks the full lifecycle of RM-001 §3 and reaches Ready', async () => {
        const kernel = new AurelianKernel();
        const trail = stateTrail(kernel);
        kernel.registry.register(new MockEngine({ id: 'a' }));

        await kernel.boot();

        assert.deepEqual(trail, ['Booting', 'Configuring', 'Registering', 'Validating', 'Ready']);
        assert.equal(kernel.state, 'Ready');
    });

    await t.test('drives initialize then start exactly once per engine', async () => {
        const kernel = new AurelianKernel();
        const a = new MockEngine({ id: 'a' });
        const b = new MockEngine({ id: 'b' });
        kernel.registry.register(a);
        kernel.registry.register(b);

        await kernel.boot();

        for (const e of [a, b]) {
            assert.deepEqual(e.lifecycle, { initialize: 1, start: 1, stop: 0, dispose: 0 });
        }
    });

    await t.test('emits EngineRegistered per engine and KernelBooted once', async () => {
        const kernel = new AurelianKernel();
        const registered = recorder(kernel, [KernelEvents.EngineRegistered]);
        const booted = recorder(kernel, [KernelEvents.Booted]);
        kernel.registry.register(new MockEngine({ id: 'a', version: '2.1.0' }));
        kernel.registry.register(new MockEngine({ id: 'b' }));

        await kernel.boot();

        assert.deepEqual(registered.map(e => (e.payload as { engineId: string }).engineId), ['a', 'b']);
        assert.equal((registered[0]?.payload as { version: string }).version, '2.1.0');
        assert.equal(booted.length, 1);
        assert.equal((booted[0]?.payload as { engines: number }).engines, 2);
    });

    await t.test('boots with no engines at all', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        assert.equal(kernel.state, 'Ready');
        assert.equal(kernel.getHealth().status, 'Unknown', 'nothing tracked yet is Unknown');
    });

    await t.test('refuses to boot from any state other than Shutdown', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        await assert.rejects(() => kernel.boot(), /can only boot from Shutdown/);
        assert.equal(kernel.state, 'Ready', 'the refused boot must not disturb the state');
    });

    await t.test('records a boot time and reports the kernel version', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        const m = kernel.getMetrics();
        assert.equal(typeof m.bootTime, 'number');
        assert.ok((m.bootTime ?? -1) >= 0);
        assert.equal(m.version, KERNEL_VERSION);
    });
});

test('kernel boot failure', async (t) => {
    await t.test('an engine failing to initialize sends the kernel to SafeMode', async () => {
        const kernel = new AurelianKernel();
        const safeMode = recorder(kernel, [KernelEvents.EnteredSafeMode]);
        kernel.registry.register(new MockEngine({ id: 'broken', failOnInitialize: true }));

        // The error is rethrown so the caller knows boot failed, but the kernel must be
        // left in a defined state rather than wherever the throw happened to land.
        await assert.rejects(() => kernel.boot(), /simulated initialize failure/);

        assert.equal(kernel.state, 'SafeMode');
        assert.equal(safeMode.length, 1);
        assert.equal((safeMode[0]?.payload as { failedEngineId: string }).failedEngineId, 'broken');
    });

    await t.test('an engine failing to start sends the kernel to SafeMode', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'broken', failOnStart: true }));

        await assert.rejects(() => kernel.boot(), /simulated start failure/);
        assert.equal(kernel.state, 'SafeMode');
    });

    await t.test('SafeMode never reaches Ready and refuses dispatch', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'broken', failOnStart: true }));
        await assert.rejects(() => kernel.boot());

        await assert.rejects(
            () => kernel.commandBus.dispatch(makeCommand('Anything')),
            KernelNotReadyError
        );
        assert.equal(kernel.getMetrics().rejectedDispatches, 1);
    });

    await t.test('SafeMode reports Unhealthy regardless of engine-level health', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'ok' }));
        kernel.registry.register(new MockEngine({ id: 'broken', failOnStart: true }));
        await assert.rejects(() => kernel.boot());

        const health = kernel.getHealth();
        assert.equal(health.state, 'SafeMode');
        assert.equal(health.status, 'Unhealthy', 'the platform is not delivering its contract');
        assert.equal(health.engines.find(e => e.id === 'ok')?.status, 'Healthy');
        assert.equal(health.engines.find(e => e.id === 'broken')?.status, 'Degraded');
    });

    await t.test('a failure part-way through leaves earlier engines started', async () => {
        const kernel = new AurelianKernel();
        const first = new MockEngine({ id: 'first' });
        kernel.registry.register(first);
        kernel.registry.register(new MockEngine({ id: 'second', failOnStart: true }));

        await assert.rejects(() => kernel.boot());

        assert.equal(first.lifecycle.start, 1);
        // shutdown() must still be able to clean them up.
        await kernel.shutdown();
        assert.equal(first.lifecycle.dispose, 1);
        assert.equal(kernel.state, 'Shutdown');
    });

    await t.test('a structurally incomplete engine fails Validating, not Registering', async () => {
        const kernel = new AurelianKernel();
        const trail = stateTrail(kernel);
        // Missing executeQuery: the Validating phase of RFC-001 §6 exists precisely to
        // catch a contract that only type-checks at compile time.
        const partial = {
            id: 'partial',
            name: 'Partial',
            version: '1.0.0',
            initialize: async () => {},
            start: async () => {},
            stop: async () => {},
            dispose: async () => {},
            canHandle: () => false,
            execute: async () => ({ success: true, events: [] }),
            canHandleQuery: () => false
        } as unknown as Engine;
        kernel.registry.register(partial);

        await assert.rejects(() => kernel.boot(), /does not implement executeQuery/);

        assert.equal(kernel.state, 'SafeMode');
        assert.ok(trail.includes('Validating'), 'it must have got as far as Validating');
        assert.ok(!trail.includes('Ready'));
    });

    await t.test('an engine with a blank version fails validation', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'unversioned', version: '  ' }));
        await assert.rejects(() => kernel.boot(), /does not declare a version/);
    });
});

test('kernel dispatch', async (t) => {
    async function ready(): Promise<{ kernel: AurelianKernel; engine: MockEngine }> {
        const kernel = new AurelianKernel();
        const engine = new MockEngine({
            id: 'worker',
            commandTypes: ['Work', 'Fail', 'Crash'],
            queryTypes: ['Ask']
        });
        kernel.registry.register(engine);
        await kernel.boot();
        return { kernel, engine };
    }

    await t.test('refuses dispatch before boot', async () => {
        const kernel = new AurelianKernel();
        await assert.rejects(() => kernel.commandBus.dispatch(makeCommand('Work')), KernelNotReadyError);
        await assert.rejects(() => kernel.queryBus.execute(makeQuery('Ask')), KernelNotReadyError);
        assert.equal(kernel.getMetrics().rejectedDispatches, 2);
        assert.equal(kernel.getMetrics().commandsProcessed, 0, 'a refused dispatch is not processed');
    });

    await t.test('routes a command and a query to the engine', async () => {
        const { kernel, engine } = await ready();

        const c = await kernel.commandBus.dispatch(makeCommand('Work', { n: 1 }));
        const q = await kernel.queryBus.execute(makeQuery('Ask', { n: 2 }));

        assert.equal(c.success, true);
        assert.deepEqual(c.output, { n: 1 });
        assert.equal(q.success, true);
        assert.deepEqual(q.output, { n: 2 });
        assert.equal(engine.receivedCommands.length, 1);
        assert.equal(engine.receivedQueries.length, 1);
    });

    await t.test('emits IntentDispatched carrying the caller correlation id', async () => {
        const { kernel } = await ready();
        const dispatched = recorder(kernel, [KernelEvents.IntentDispatched]);
        const command = makeCommand('Work');

        await kernel.commandBus.dispatch(command);

        assert.equal(dispatched.length, 1);
        const payload = dispatched[0]?.payload as {
            commandId: string; commandType: string; engineId: string; success: boolean;
        };
        assert.equal(payload.commandId, command.id);
        assert.equal(payload.commandType, 'Work');
        assert.equal(payload.engineId, 'worker');
        assert.equal(payload.success, true);
        assert.equal(
            dispatched[0]?.correlationId,
            command.metadata.correlationId,
            'causality must be traceable end to end (RFC-001 §12)'
        );
    });

    await t.test('an unroutable command does not emit IntentDispatched', async () => {
        const { kernel } = await ready();
        const dispatched = recorder(kernel, [KernelEvents.IntentDispatched]);

        const result = await kernel.commandBus.dispatch(makeCommand('NobodyHandlesThis'));

        assert.equal(result.success, false);
        assert.equal(dispatched.length, 0, 'no engine acted, so no intent was dispatched');
    });

    await t.test('transitions Ready -> Running -> Ready around a dispatch', async () => {
        const { kernel } = await ready();
        const trail = stateTrail(kernel);

        await kernel.commandBus.dispatch(makeCommand('Work'));

        assert.deepEqual(trail, ['Running', 'Ready']);
        assert.equal(kernel.state, 'Ready');
    });

    await t.test('concurrent dispatch produces exactly one Running/Ready pair', async () => {
        const { kernel } = await ready();
        const trail = stateTrail(kernel);

        await Promise.all(
            Array.from({ length: 25 }, () => kernel.commandBus.dispatch(makeCommand('Work')))
        );

        assert.deepEqual(
            trail,
            ['Running', 'Ready'],
            'the state machine tracks whether work is in flight, not how much'
        );
        assert.equal(kernel.state, 'Ready');
    });

    await t.test('a crashing engine is contained and counted as an engine failure', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({
            id: 'worker', commandTypes: ['Crash'], crashCommands: true
        }));
        await kernel.boot();

        const result = await kernel.commandBus.dispatch(makeCommand('Crash'));

        assert.equal(result.success, false);
        assert.equal(kernel.state, 'Ready', 'the kernel survives an engine crash');

        const m = kernel.getMetrics();
        assert.equal(m.engineFailures, 1);
        assert.equal(m.failedCommands, 1);
        assert.equal(m.commandsProcessed, 1);
    });

    await t.test('repeated failures degrade then break the engine health', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({
            id: 'worker', commandTypes: ['*'], failCommands: true
        }));
        await kernel.boot();
        assert.equal(kernel.getHealth().status, 'Healthy');

        await kernel.commandBus.dispatch(makeCommand('X'));
        assert.equal(kernel.getHealth().status, 'Degraded');

        await kernel.commandBus.dispatch(makeCommand('X'));
        await kernel.commandBus.dispatch(makeCommand('X'));
        assert.equal(kernel.getHealth().status, 'Unhealthy');
        assert.equal(kernel.getHealth().state, 'Ready', 'unhealthy is not the same as not running');
    });

    await t.test('a validation error rejects and is counted, without reaching an engine', async () => {
        const { kernel, engine } = await ready();

        await assert.rejects(() => kernel.commandBus.dispatch({ id: '', type: 'Work' } as never));

        assert.equal(engine.receivedCommands.length, 0);
        const m = kernel.getMetrics();
        assert.equal(m.failedCommands, 1);
        assert.equal(kernel.state, 'Ready', 'the kernel returns to Ready after a rejected envelope');
    });

    await t.test('publishes domain events returned by an engine onto the kernel event bus', async () => {
        const kernel = new AurelianKernel();
        const domainEvent: Event = {
            id: 'evt-domain-1',
            type: 'DomainFactOccurred',
            payload: { ok: true },
            timestamp: Date.now(),
            correlationId: 'corr-domain-1'
        };
        kernel.registry.register(new MockEngine({
            id: 'emitter',
            commandTypes: ['Emit'],
            emitEvents: [domainEvent]
        }));
        await kernel.boot();

        const seen = recorder(kernel, ['DomainFactOccurred', KernelEvents.IntentDispatched]);
        const result = await kernel.commandBus.dispatch(makeCommand('Emit'));

        assert.equal(result.success, true);
        assert.deepEqual(
            seen.map(e => e.type),
            ['DomainFactOccurred', KernelEvents.IntentDispatched],
            'domain events must be broadcast before IntentDispatched completes the dispatch'
        );
        assert.equal(seen[0]?.id, domainEvent.id);
    });
});

test('kernel pause and resume', async (t) => {
    async function ready(latencyMs = 0): Promise<AurelianKernel> {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'worker', commandTypes: ['*'], latencyMs }));
        await kernel.boot();
        return kernel;
    }

    await t.test('pausing refuses dispatch and resuming restores it', async () => {
        const kernel = await ready();

        await kernel.pause();
        assert.equal(kernel.state, 'Paused');
        await assert.rejects(() => kernel.commandBus.dispatch(makeCommand('X')), KernelNotReadyError);

        await kernel.resume();
        assert.equal(kernel.state, 'Ready');
        assert.equal((await kernel.commandBus.dispatch(makeCommand('X'))).success, true);
    });

    await t.test('pause and resume are idempotent', async () => {
        const kernel = await ready();
        await kernel.pause();
        await kernel.pause();
        assert.equal(kernel.state, 'Paused');
        await kernel.resume();
        await kernel.resume();
        assert.equal(kernel.state, 'Ready');
    });

    await t.test('pause waits for in-flight work to drain before taking effect', async () => {
        const kernel = await ready(20);
        let settled = false;
        const inFlight = kernel.commandBus.dispatch(makeCommand('X')).then(r => { settled = true; return r; });

        await kernel.pause();

        assert.equal(settled, true, 'pause must not resolve while work is still in flight');
        assert.equal(kernel.state, 'Paused');
        assert.equal((await inFlight).success, true, 'in-flight work must not be cancelled');
    });

    await t.test('a pending pause refuses new dispatch so the drain can complete', async () => {
        const kernel = await ready(20);
        const inFlight = kernel.commandBus.dispatch(makeCommand('X'));
        const pausing = kernel.pause();

        await assert.rejects(
            () => kernel.commandBus.dispatch(makeCommand('Y')),
            /pause is pending/
        );

        await Promise.all([inFlight, pausing]);
        assert.equal(kernel.state, 'Paused');
    });

    await t.test('resuming is refused from a state with no path back to Ready', async () => {
        const kernel = new AurelianKernel();
        await assert.rejects(() => kernel.resume(), /Cannot resume from state Shutdown/);
    });

    await t.test('pausing is refused before boot', async () => {
        await assert.rejects(() => new AurelianKernel().pause(), /Cannot pause from state Shutdown/);
    });
});

test('kernel shutdown', async (t) => {
    await t.test('stops and disposes every engine before reporting Shutdown', async () => {
        const kernel = new AurelianKernel();
        const engine = new MockEngine({ id: 'worker' });
        kernel.registry.register(engine);
        await kernel.boot();

        // The Alpha 0.0.1 kernel set the state first, so it claimed to be shut down while
        // engines were still running and still accepting dispatch.
        let stoppedWhenStateChanged = -1;
        kernel.eventBus.subscribe(KernelEvents.StateChanged, e => {
            if ((e.payload as { next: KernelState }).next === 'Shutdown') {
                stoppedWhenStateChanged = engine.lifecycle.stop;
            }
        });

        await kernel.shutdown();

        assert.equal(stoppedWhenStateChanged, 1, 'engines must already be stopped by then');
        assert.deepEqual(engine.lifecycle, { initialize: 1, start: 1, stop: 1, dispose: 1 });
        assert.equal(kernel.state, 'Shutdown');
    });

    await t.test('emits KernelShutdown with an uptime', async () => {
        const kernel = new AurelianKernel();
        const shutdown = recorder(kernel, [KernelEvents.Shutdown]);
        await kernel.boot();
        await kernel.shutdown();

        assert.equal(shutdown.length, 1);
        assert.equal(typeof (shutdown[0]?.payload as { uptimeMs: number }).uptimeMs, 'number');
    });

    await t.test('one badly behaved engine cannot block the cleanup of the others', async () => {
        const kernel = new AurelianKernel();
        const bad = new MockEngine({ id: 'bad', failOnStop: true });
        const good = new MockEngine({ id: 'good' });
        kernel.registry.register(bad);
        kernel.registry.register(good);
        await kernel.boot();

        await kernel.shutdown();

        assert.equal(good.lifecycle.stop, 1);
        assert.equal(good.lifecycle.dispose, 1);
        assert.equal(bad.lifecycle.dispose, 0, 'dispose is skipped when stop throws');
        assert.equal(kernel.state, 'Shutdown');
        assert.ok(kernel.getMetrics().engineFailures >= 1, 'the failure must be recorded, not hidden');
    });

    await t.test('shutting down an already-shut-down kernel is a no-op', async () => {
        const kernel = new AurelianKernel();
        const engine = new MockEngine({ id: 'worker' });
        kernel.registry.register(engine);
        await kernel.boot();
        await kernel.shutdown();
        await kernel.shutdown();
        assert.equal(engine.lifecycle.stop, 1, 'engines must not be stopped twice');
    });

    await t.test('shutting down from Paused is permitted', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'worker' }));
        await kernel.boot();
        await kernel.pause();
        await kernel.shutdown();
        assert.equal(kernel.state, 'Shutdown');
    });

    await t.test('the kernel can be restarted after shutdown', async () => {
        const kernel = new AurelianKernel();
        const engine = new MockEngine({ id: 'worker', commandTypes: ['*'] });
        kernel.registry.register(engine);

        await kernel.boot();
        await kernel.shutdown();
        await kernel.boot();

        assert.equal(kernel.state, 'Ready');
        assert.equal(engine.lifecycle.initialize, 2, 'a restart re-initializes its engines');
        assert.equal((await kernel.commandBus.dispatch(makeCommand('X'))).success, true);
    });

    await t.test('shutdown while dispatch is in flight leaves the counter usable', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'worker', commandTypes: ['*'], latencyMs: 20 }));
        await kernel.boot();

        const inFlight = kernel.commandBus.dispatch(makeCommand('X'));
        await kernel.shutdown();
        await inFlight;

        // A straggler settling after the reset must not push the in-flight count negative,
        // which would stop the next boot from ever leaving Running.
        await kernel.boot();
        const trail = stateTrail(kernel);
        await kernel.commandBus.dispatch(makeCommand('X'));
        assert.deepEqual(trail, ['Running', 'Ready']);
    });
});

test('kernel observability', async (t) => {
    await t.test('counts commands, queries and failures separately', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({
            id: 'ok', commandTypes: ['Ok'], queryTypes: ['Ok']
        }));
        kernel.registry.register(new MockEngine({
            id: 'bad', commandTypes: ['Bad'], queryTypes: ['Bad'],
            failCommands: true, failQueries: true
        }));
        await kernel.boot();

        await kernel.commandBus.dispatch(makeCommand('Ok'));
        await kernel.commandBus.dispatch(makeCommand('Bad'));
        await kernel.queryBus.execute(makeQuery('Ok'));
        await kernel.queryBus.execute(makeQuery('Bad'));

        const m = kernel.getMetrics();
        assert.equal(m.commandsProcessed, 2);
        assert.equal(m.failedCommands, 1);
        assert.equal(m.queriesProcessed, 2);
        assert.equal(m.failedQueries, 1);
        assert.equal(m.registeredEngines, 2);
    });

    await t.test('records query latency, which Alpha 0.0.1 measured and discarded', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'w', queryTypes: ['*'], latencyMs: 5 }));
        await kernel.boot();

        await kernel.queryBus.execute(makeQuery('Ask'));

        const m = kernel.getMetrics();
        assert.equal(m.query.count, 1);
        assert.ok(m.query.averageMs > 0, 'query timing must actually be retained');
        assert.ok(m.query.peakMs >= m.query.averageMs);
        assert.equal(m.command.count, 0, 'command and query timings must not be conflated');
    });

    await t.test('averageDispatchTime remains the command average for compatibility', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'w', commandTypes: ['*'], latencyMs: 5 }));
        await kernel.boot();
        await kernel.commandBus.dispatch(makeCommand('X'));

        const m = kernel.getMetrics();
        assert.equal(m.averageDispatchTime, m.command.averageMs);
        assert.equal(m.peakDispatchTime, m.command.peakMs);
    });

    await t.test('counts every published event, including its own lifecycle events', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        const before = kernel.getMetrics().eventsPublished;

        kernel.eventBus.publish({ id: 'e-1', type: 'TestEvent', payload: 'x', timestamp: Date.now() });

        assert.equal(kernel.getMetrics().eventsPublished, before + 1);
    });

    await t.test('a throwing subscriber is counted as a failed event, not a failed publish', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        kernel.eventBus.subscribe('TestEvent', () => { throw new Error('subscriber exploded'); });

        assert.doesNotThrow(() => kernel.eventBus.publish({
            id: 'e-1', type: 'TestEvent', payload: 'x', timestamp: Date.now()
        }));
        assert.equal(kernel.getMetrics().failedEvents, 1);
    });

    await t.test('isolated failures are recorded rather than printed to a console', async () => {
        // "Contained" must not mean "hidden": every failure the kernel swallows has to be
        // recoverable from its own surface, not from stderr.
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'bad', failOnStop: true }));
        await kernel.boot();

        kernel.eventBus.subscribe('TestEvent', () => { throw new Error('subscriber exploded'); });
        kernel.eventBus.publish({ id: 'e-1', type: 'TestEvent', payload: null, timestamp: Date.now() });
        await kernel.shutdown();

        const sources = kernel.failures.recent().map(r => r.source);
        assert.ok(sources.includes('event:TestEvent'), `expected an event failure in ${sources.join(', ')}`);
        assert.ok(sources.includes('shutdown:bad'), `expected a shutdown failure in ${sources.join(', ')}`);
        assert.equal(kernel.getMetrics().isolatedFailures, kernel.failures.total);
        assert.ok(kernel.failures.total >= 2);
    });

    await t.test('a failure reporter can stream isolated failures out of the kernel', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        const reported: string[] = [];
        kernel.failures.setReporter(r => reported.push(r.source));

        kernel.eventBus.subscribe('TestEvent', () => { throw new Error('boom'); });
        kernel.eventBus.publish({ id: 'e-1', type: 'TestEvent', payload: null, timestamp: Date.now() });

        assert.deepEqual(reported, ['event:TestEvent']);
    });

    await t.test('a clean run records no isolated failures', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'w', commandTypes: ['*'] }));
        await kernel.boot();
        await kernel.commandBus.dispatch(makeCommand('X'));
        await kernel.shutdown();

        assert.equal(kernel.getMetrics().isolatedFailures, 0);
        assert.deepEqual(kernel.failures.recent(), []);
    });

    await t.test('metrics are assembled on demand and never perturb what they measure', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'w', commandTypes: ['*'] }));
        await kernel.boot();
        await kernel.commandBus.dispatch(makeCommand('X'));

        const before = kernel.getMetrics();
        for (let i = 0; i < 10; i++) kernel.getMetrics();
        const after = kernel.getMetrics();

        assert.equal(after.commandsProcessed, before.commandsProcessed);
        assert.equal(after.eventsPublished, before.eventsPublished, 'RFC-001 §12: observation is inert');
        assert.equal(after.state, before.state);
    });

    await t.test('reports resource usage and uptime', async () => {
        const kernel = new AurelianKernel();
        await kernel.boot();
        const m = kernel.getMetrics();
        assert.ok(m.memoryUsage.heapUsed > 0);
        assert.ok(m.memoryUsage.rss > 0);
        assert.ok(m.cpuTime > 0);
        assert.ok(m.uptime >= 0);
    });

    await t.test('health reflects the current state and every tracked engine', async () => {
        const kernel = new AurelianKernel();
        kernel.registry.register(new MockEngine({ id: 'a' }));
        kernel.registry.register(new MockEngine({ id: 'b' }));
        await kernel.boot();

        const h = kernel.getHealth();
        assert.equal(h.state, 'Ready');
        assert.equal(h.status, 'Healthy');
        assert.deepEqual(h.engines.map(e => e.id).sort(), ['a', 'b']);
        assert.equal(typeof h.checkedAt, 'number');
    });
});
