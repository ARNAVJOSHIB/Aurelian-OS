// src/tests/unit/query-bus.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { LocalQueryBus } from '../../kernel/query-bus/LocalQueryBus.ts';
import { LocalEngineRegistry } from '../../kernel/registry/LocalEngineRegistry.ts';
import { ValidationError } from '../../kernel/validation/envelope.ts';
import { MockEngine, makeQuery } from '../../testing/MockEngine.ts';

function setup(engines: MockEngine[]): LocalQueryBus {
    const registry = new LocalEngineRegistry();
    for (const e of engines) registry.register(e);
    return new LocalQueryBus(registry);
}

test('query bus', async (t) => {
    await t.test('routes to the engine that claims the query', async () => {
        const a = new MockEngine({ id: 'a', queryTypes: ['GetA'] });
        const b = new MockEngine({ id: 'b', queryTypes: ['GetB'] });
        const bus = setup([a, b]);

        const result = await bus.execute(makeQuery('GetB', { k: 'v' }));

        assert.equal(result.success, true);
        assert.equal(result.engineId, 'b');
        assert.deepEqual(result.output, { k: 'v' });
        assert.equal(a.receivedQueries.length, 0);
    });

    await t.test('command handling and query handling are independent capabilities', async () => {
        // An engine claiming commands must not thereby claim queries.
        const engine = new MockEngine({ id: 'a', commandTypes: ['*'] });
        const bus = setup([engine]);

        const result = await bus.execute(makeQuery('Anything'));

        assert.equal(result.success, false);
        assert.match(result.error?.message ?? '', /No handler registered/);
    });

    await t.test('fails gracefully when no engine claims the query', async () => {
        const result = await setup([new MockEngine({ id: 'a', queryTypes: ['GetA'] })])
            .execute(makeQuery('GetUnknown'));

        assert.equal(result.success, false);
        assert.match(result.error?.message ?? '', /No handler registered/);
    });

    await t.test('a handled failure is reported as failure, not as a crash', async () => {
        const result = await setup([new MockEngine({ id: 'a', queryTypes: ['*'], failQueries: true })])
            .execute(makeQuery('Get'));

        assert.equal(result.success, false);
        assert.notEqual(result.crashed, true);
    });

    await t.test('a throwing engine is isolated into a failure result', async () => {
        const result = await setup([new MockEngine({ id: 'a', queryTypes: ['*'], crashQueries: true })])
            .execute(makeQuery('Get'));

        assert.equal(result.success, false);
        assert.equal(result.crashed, true);
        assert.equal(result.engineId, 'a');
    });

    await t.test('rejects a malformed query envelope before routing', async () => {
        const engine = new MockEngine({ id: 'a', queryTypes: ['*'] });
        const bus = setup([engine]);

        await assert.rejects(() => bus.execute({ id: 'q', type: '' } as never), ValidationError);
        assert.equal(engine.receivedQueries.length, 0);
    });

    await t.test('routing is first-match-wins in registration order', async () => {
        const first = new MockEngine({ id: 'first', queryTypes: ['*'] });
        const second = new MockEngine({ id: 'second', queryTypes: ['*'] });

        const result = await setup([first, second]).execute(makeQuery('Get'));

        assert.equal(result.engineId, 'first');
    });
});
