// src/tests/unit/base-engine.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { BaseEngine } from '../../engines/BaseEngine.ts';
import { makeCommand, makeQuery } from '../../testing/MockEngine.ts';

class TestAdapterEngine extends BaseEngine {
    constructor() {
        super('engine:test-adapter', 'Test Adapter', '1.0.0');
    }
}

test('base engine adapter', async (t) => {
    await t.test('exposes identity and default no-op lifecycle hooks', async () => {
        const engine = new TestAdapterEngine();
        assert.equal(engine.id, 'engine:test-adapter');
        assert.equal(engine.name, 'Test Adapter');
        assert.equal(engine.version, '1.0.0');

        await engine.initialize();
        await engine.start();
        await engine.stop();
        await engine.dispose();
    });

    await t.test('declines unhandled commands and queries safely without throwing', async () => {
        const engine = new TestAdapterEngine();
        const cmd = makeCommand('UnsupportedCommand');
        const qry = makeQuery('UnsupportedQuery');

        assert.equal(engine.canHandle(cmd), false);
        assert.equal(engine.canHandleQuery(qry), false);

        const cmdResult = await engine.execute(cmd);
        assert.equal(cmdResult.success, false);
        assert.deepEqual(cmdResult.events, []);
        assert.match(cmdResult.error?.message ?? '', /cannot handle command type UnsupportedCommand/);

        const qryResult = await engine.executeQuery(qry);
        assert.equal(qryResult.success, false);
        assert.match(qryResult.error?.message ?? '', /cannot handle query type UnsupportedQuery/);
    });
});
