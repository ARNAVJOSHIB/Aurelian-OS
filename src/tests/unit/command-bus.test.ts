// src/tests/unit/command-bus.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { LocalCommandBus } from '../../kernel/command-bus/LocalCommandBus.ts';
import { LocalEngineRegistry } from '../../kernel/registry/LocalEngineRegistry.ts';
import { ValidationError } from '../../kernel/validation/envelope.ts';
import { MockEngine, makeCommand } from '../../testing/MockEngine.ts';

function setup(engines: MockEngine[]): LocalCommandBus {
    const registry = new LocalEngineRegistry();
    for (const e of engines) registry.register(e);
    return new LocalCommandBus(registry);
}

test('command bus', async (t) => {
    await t.test('routes to the engine that claims the command', async () => {
        const a = new MockEngine({ id: 'a', commandTypes: ['Alpha'] });
        const b = new MockEngine({ id: 'b', commandTypes: ['Beta'] });
        const bus = setup([a, b]);

        const result = await bus.dispatch(makeCommand('Beta', { n: 7 }));

        assert.equal(result.success, true);
        assert.equal(result.engineId, 'b');
        assert.deepEqual(result.output, { n: 7 });
        assert.equal(a.receivedCommands.length, 0, 'the non-matching engine must not be invoked');
        assert.equal(b.receivedCommands.length, 1);
    });

    await t.test('fails gracefully when no engine claims the command', async () => {
        const bus = setup([new MockEngine({ id: 'a', commandTypes: ['Alpha'] })]);

        const result = await bus.dispatch(makeCommand('Unclaimed'));

        assert.equal(result.success, false);
        assert.match(result.error?.message ?? '', /No handler registered/);
        assert.equal(result.engineId, undefined);
    });

    await t.test('routing is first-match-wins in registration order', async () => {
        // Both claim everything. The earlier registration must win, so routing is
        // deterministic rather than dependent on map iteration order.
        const first = new MockEngine({ id: 'first', commandTypes: ['*'] });
        const second = new MockEngine({ id: 'second', commandTypes: ['*'] });
        const bus = setup([first, second]);

        const result = await bus.dispatch(makeCommand('Anything'));

        assert.equal(result.engineId, 'first');
        assert.equal(second.receivedCommands.length, 0);
    });

    await t.test('a handled failure is reported as failure, not marked as a crash', async () => {
        const bus = setup([new MockEngine({ id: 'a', commandTypes: ['*'], failCommands: true })]);

        const result = await bus.dispatch(makeCommand('Thing'));

        assert.equal(result.success, false);
        assert.ok(result.error);
        assert.notEqual(result.crashed, true, 'a returned failure is not a crash');
    });

    await t.test('a throwing engine is isolated into a failure result (RFC-001 §11)', async () => {
        const bus = setup([new MockEngine({ id: 'a', commandTypes: ['*'], crashCommands: true })]);

        // The throw must not escape the bus; a crashing engine cannot take down the caller.
        const result = await bus.dispatch(makeCommand('Thing'));

        assert.equal(result.success, false);
        assert.equal(result.crashed, true, 'a crash must remain distinguishable from a failure');
        assert.equal(result.engineId, 'a');
        assert.match(result.error?.message ?? '', /simulated command crash/);
    });

    await t.test('a crashing engine does not prevent later dispatches to a healthy one', async () => {
        const bad = new MockEngine({ id: 'bad', commandTypes: ['Bad'], crashCommands: true });
        const good = new MockEngine({ id: 'good', commandTypes: ['Good'] });
        const bus = setup([bad, good]);

        await bus.dispatch(makeCommand('Bad'));
        const result = await bus.dispatch(makeCommand('Good'));

        assert.equal(result.success, true, 'unrelated components must continue operating');
    });

    await t.test('rejects a malformed command envelope before routing', async () => {
        const engine = new MockEngine({ id: 'a', commandTypes: ['*'] });
        const bus = setup([engine]);

        await assert.rejects(() => bus.dispatch({ id: '', type: 'x' } as never), ValidationError);
        assert.equal(engine.receivedCommands.length, 0, 'invalid input must never reach an engine');
    });

    await t.test('concurrent dispatches each receive their own result', async () => {
        const bus = setup([new MockEngine({ id: 'a', commandTypes: ['*'], latencyMs: 5 })]);

        const results = await Promise.all(
            Array.from({ length: 20 }, (_, i) => bus.dispatch(makeCommand('Thing', { n: i })))
        );

        assert.deepEqual(
            results.map(r => (r.output as { n: number }).n),
            Array.from({ length: 20 }, (_, i) => i)
        );
    });

    await t.test('an empty registry fails gracefully', async () => {
        const result = await setup([]).dispatch(makeCommand('Thing'));
        assert.equal(result.success, false);
    });
});
