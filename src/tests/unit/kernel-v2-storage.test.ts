// src/tests/unit/kernel-v2-storage.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel, KernelNotReadyError } from '../../kernel/core/AurelianKernel.ts';
import { KernelEvents } from '../../kernel/interfaces/index.ts';
import type { Engine, PlatformService } from '../../kernel/interfaces/index.ts';
import { StorageService } from '../../services/StorageService.ts';
import { BackupService } from '../../storage/security/BackupService.ts';
import { encryptString } from '../../storage/security/CryptoVault.ts';
import { SqliteDatabaseManager } from '../../storage/sqlite/SqliteDatabaseManager.ts';
import { SqliteRepository } from '../../storage/sqlite/SqliteRepository.ts';
import { MockEngine, makeCommand, makeQuery } from '../../testing/MockEngine.ts';

function svc(id: string, log: string[], dependencies: string[] = []): PlatformService {
    return {
        id,
        name: `Service ${id}`,
        version: '1.0.0',
        dependencies,
        async initialize() { log.push(`init:${id}`); },
        async start() { log.push(`start:${id}`); },
        async stop() { log.push(`stop:${id}`); },
        async dispose() { log.push(`dispose:${id}`); }
    };
}

test('SafeMode allowed command/query subset and recovery shutdown', async () => {
    const kernel = new AurelianKernel();
    kernel.registry.register(new MockEngine({ id: 'broken', failOnStart: true }));
    await assert.rejects(() => kernel.boot());
    assert.equal(kernel.state, 'SafeMode');

    await assert.rejects(() => kernel.commandBus.dispatch(makeCommand('Anything')), KernelNotReadyError);
    await assert.rejects(() => kernel.queryBus.execute(makeQuery('UnknownQuery')), KernelNotReadyError);
    assert.equal(kernel.getMetrics().rejectedDispatches, 2);

    const healthRes = await kernel.queryBus.execute(makeQuery('KernelHealthQuery'));
    assert.equal(healthRes.success, true);
    assert.equal((healthRes.output as { state: string }).state, 'SafeMode');

    const diagRes = await kernel.queryBus.execute(makeQuery('SafeModeDiagnostics'));
    assert.equal(diagRes.success, true);
    assert.equal((diagRes.output as { inSafeMode: boolean }).inSafeMode, true);

    const verifyRes = await kernel.commandBus.dispatch(makeCommand('VerifyIntegrity'));
    assert.equal(verifyRes.success, true);
    assert.equal((verifyRes.output as { valid: boolean }).valid, false);

    const backupRes = await kernel.commandBus.dispatch(makeCommand('BackupSnapshot'));
    assert.equal(backupRes.success, true);
    assert.equal((backupRes.output as { state: string }).state, 'SafeMode');

    const shutdownRes = await kernel.commandBus.dispatch(makeCommand('RecoveryShutdown'));
    assert.equal(shutdownRes.success, true);
    assert.equal(kernel.state, 'Shutdown');
});

test('RegisterEngine and UnregisterEngine pre-boot and at runtime', async () => {
    const kernel = new AurelianKernel();
    const events: string[] = [];
    kernel.eventBus.subscribe(KernelEvents.EngineRegistered, e => {
        events.push(`reg:${(e.payload as { engineId: string }).engineId}`);
    });
    kernel.eventBus.subscribe(KernelEvents.EngineUnregistered, e => {
        events.push(`unreg:${(e.payload as { engineId: string }).engineId}`);
    });

    const pre = new MockEngine({ id: 'pre-eng', commandTypes: ['PreCmd'] });
    const preReg = await kernel.commandBus.dispatch(makeCommand('RegisterEngine', { engine: pre }));
    assert.equal(preReg.success, true);
    assert.equal((preReg.output as { started: boolean }).started, false);
    assert.equal(kernel.state, 'Shutdown');

    await kernel.boot();
    assert.equal(pre.lifecycle.start, 1);
    assert.deepEqual(events, ['reg:pre-eng']);

    const bad = { id: 'bad', name: 'Bad', version: '1.0.0' } as unknown as Engine;
    assert.equal((await kernel.commandBus.dispatch(makeCommand('RegisterEngine', { engine: bad }))).success, false);

    const failing = new MockEngine({ id: 'fail-rt', failOnStart: true });
    assert.equal((await kernel.commandBus.dispatch(makeCommand('RegisterEngine', { engine: failing }))).success, false);
    assert.equal(kernel.registry.has('fail-rt'), false);
    assert.equal(kernel.state, 'Ready');

    const runtimeEng = new MockEngine({ id: 'rt-eng', commandTypes: ['RtCmd'], queryTypes: ['RtQry'] });
    const rtReg = await kernel.commandBus.dispatch(makeCommand('RegisterEngine', { engine: runtimeEng }));
    assert.equal(rtReg.success, true);
    assert.equal((rtReg.output as { started: boolean }).started, true);
    assert.equal(runtimeEng.lifecycle.start, 1);
    assert.equal((await kernel.commandBus.dispatch(makeCommand('RtCmd', { ok: 1 }))).success, true);
    assert.ok(kernel.getHealth().engines.some(e => e.id === 'rt-eng'));

    const unreg = await kernel.commandBus.dispatch(makeCommand('UnregisterEngine', { engineId: 'rt-eng' }));
    assert.equal(unreg.success, true);
    assert.equal(runtimeEng.lifecycle.stop, 1);
    assert.equal(runtimeEng.lifecycle.dispose, 1);
    assert.equal(kernel.registry.has('rt-eng'), false);
    assert.equal(kernel.getHealth().engines.some(e => e.id === 'rt-eng'), false);
    assert.deepEqual(events, ['reg:pre-eng', 'reg:rt-eng', 'unreg:rt-eng']);
    assert.equal((await kernel.commandBus.dispatch(makeCommand('RtCmd'))).success, false);

    // Direct registry.unregister also untracks health.
    assert.equal(kernel.registry.unregister('pre-eng'), true);
    assert.equal(kernel.getHealth().engines.some(e => e.id === 'pre-eng'), false);
    await kernel.shutdown();
});

test('service topological boot ordering and cyclic dependency rejection', async () => {
    const kernel = new AurelianKernel();
    const log: string[] = [];
    // Register dependent child before parent to prove topological sorting.
    kernel.services.register(svc('svc:child', log, ['svc:parent']));
    kernel.services.register(svc('svc:parent', log));

    await kernel.boot();
    assert.deepEqual(log.slice(0, 4), ['init:svc:parent', 'start:svc:parent', 'init:svc:child', 'start:svc:child']);

    await kernel.shutdown();
    assert.deepEqual(log.slice(4), ['stop:svc:child', 'dispose:svc:child', 'stop:svc:parent', 'dispose:svc:parent']);

    const cyclic = new AurelianKernel();
    const cycleLog: string[] = [];
    cyclic.services.register(svc('svc:a', cycleLog, ['svc:b']));
    cyclic.services.register(svc('svc:b', cycleLog, ['svc:a']));
    await assert.rejects(() => cyclic.boot(), /cyclic service dependency/);
    assert.equal(cyclic.state, 'SafeMode');
    assert.equal(cycleLog.length, 0, 'no service starts when dependency graph has a cycle');
});

test('Migration v2 domain_records, StorageService.collection, BackupService v2, and CryptoVault passphrase', async () => {
    assert.throws(() => encryptString('secret', 'short'), /at least 8 characters/);

    const db = new SqliteDatabaseManager(':memory:');
    try {
        const applied = db.migrate();
        assert.deepEqual(applied.map(m => m.id), [1, 2]);
        assert.equal(db.migrate().length, 0);

        const col = db.collection<{ id: string; title: string; version?: number }>('goals');
        await col.save({ id: 'g-1', title: 'Preserve Agency' });
        const loaded = await col.getById('g-1');
        assert.equal(loaded?.title, 'Preserve Agency');

        loaded!.title = 'Mutated';
        assert.equal((await col.getById('g-1'))?.title, 'Preserve Agency');

        assert.equal(await col.delete('g-1'), true);
        assert.equal(await col.delete('g-1'), false);
        assert.equal(await col.getById('g-1'), null);

        await col.save({ id: 'g-1', title: 'Restored Agency' });
        assert.equal((await col.getAll()).length, 1);

        db.recordChangelog('goals', 'g-1', 'upsert', 3, '{"ok":true}', Date.now(), {
            deviceId: 'dev-1',
            hlc: '1000:0:dev-1',
            deltaPayload: '{"title":"Restored Agency"}'
        });
        const entries = db.getChangelog(0);
        assert.ok(entries.some(e => e.deviceId === 'dev-1' && e.hlc === '1000:0:dev-1'));

        db.db.prepare(
            `INSERT INTO audit_log (timestamp, actor, action, resource, outcome, prev_hash, entry_hash, details)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(100, 'system', 'boot', 'kernel', 'ok', '00', '11', '{"v":2}');

        const backup = new BackupService();
        const snap = backup.exportSnapshot(db);
        assert.equal(snap.domainRecords?.length, 1);
        assert.equal(snap.auditLog?.length, 1);

        const restoredDb = new SqliteDatabaseManager(':memory:');
        try {
            restoredDb.migrate();
            backup.restoreSnapshot(restoredDb, snap);
            const restoredCol = new SqliteRepository<{ id: string; title: string }>(
                restoredDb,
                'domain_records',
                { collection: 'goals' }
            );
            assert.equal((await restoredCol.getById('g-1'))?.title, 'Restored Agency');
            assert.equal(restoredDb.db.prepare('SELECT COUNT(*) AS c FROM audit_log').get()?.c, 1);
        } finally {
            restoredDb.close();
        }
    } finally {
        db.close();
    }

    const memStorage = new StorageService(null);
    await memStorage.initialize();
    const memColA = memStorage.collection<{ id: string; name: string }>('notes');
    const memColB = memStorage.collection<{ id: string; name: string }>('notes');
    await memColA.save({ id: 'n-1', name: 'Zero deps' });
    assert.equal((await memColB.getById('n-1'))?.name, 'Zero deps');
    await memStorage.dispose();
});
