// src/tests/unit/registry.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { LocalEngineRegistry } from '../../kernel/registry/LocalEngineRegistry.ts';
import { MockEngine } from '../../testing/MockEngine.ts';

test('engine registry', async (t) => {
    await t.test('registers and retrieves an engine', () => {
        const r = new LocalEngineRegistry();
        const e = new MockEngine({ id: 'alpha' });
        r.register(e);
        assert.equal(r.getEngine('alpha'), e);
        assert.equal(r.size, 1);
        assert.equal(r.has('alpha'), true);
    });

    await t.test('rejects a duplicate id', () => {
        const r = new LocalEngineRegistry();
        r.register(new MockEngine({ id: 'alpha' }));
        assert.throws(
            () => r.register(new MockEngine({ id: 'alpha' })),
            /already registered/
        );
        assert.equal(r.size, 1, 'a rejected registration must not alter the registry');
    });

    await t.test('rejects an engine without a usable id', () => {
        const r = new LocalEngineRegistry();
        assert.throws(() => r.register(new MockEngine({ id: '' })), TypeError);
        assert.throws(() => r.register(new MockEngine({ id: '   ' })), TypeError);
        // @ts-expect-error deliberately passing a non-engine
        assert.throws(() => r.register(null), TypeError);
        // @ts-expect-error deliberately passing a non-engine
        assert.throws(() => r.register('engine'), TypeError);
        assert.equal(r.size, 0);
    });

    await t.test('unregister reports whether it removed anything', () => {
        const r = new LocalEngineRegistry();
        r.register(new MockEngine({ id: 'alpha' }));
        assert.equal(r.unregister('alpha'), true);
        assert.equal(r.unregister('alpha'), false, 'second removal removes nothing');
        assert.equal(r.size, 0);
        assert.equal(r.getEngine('alpha'), undefined);
    });

    await t.test('getAllEngines preserves registration order, so routing is deterministic', () => {
        const r = new LocalEngineRegistry();
        for (const id of ['a', 'b', 'c']) r.register(new MockEngine({ id }));
        assert.deepEqual(r.getAllEngines().map(e => e.id), ['a', 'b', 'c']);
    });

    await t.test('getAllEngines returns a snapshot, not a live view', () => {
        const r = new LocalEngineRegistry();
        r.register(new MockEngine({ id: 'a' }));
        const snapshot = r.getAllEngines();

        r.register(new MockEngine({ id: 'b' }));
        assert.equal(snapshot.length, 1, 'the earlier snapshot must not see later registrations');

        // Mutating the snapshot must not corrupt the registry.
        snapshot.pop();
        assert.equal(r.size, 2);
    });

    await t.test('an unknown id yields undefined rather than throwing', () => {
        assert.equal(new LocalEngineRegistry().getEngine('nope'), undefined);
    });
});
