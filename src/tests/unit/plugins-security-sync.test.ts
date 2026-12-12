// src/tests/unit/plugins-security-sync.test.ts
//
// Unit + security tests for Phase 10 (Plugin Platform), Phase 11 (Security),
// Phase 12 (Synchronization), and Phase 15 (SDK & CLI).

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

import {
    AuditLog,
    AurelianKernel,
    AuthManager,
    compareHlc,
    definePlugin,
    ForbiddenError,
    KernelEvents,
    mergeHlc,
    nextHlc,
    PermissionDeniedError,
    PermissionGuard,
    PluginIntegrityError,
    PluginManager,
    sha256Hex,
    StorageService,
    SyncService,
    UnauthorizedError,
    VaultIntegrityError
} from '../../sdk/index.ts';
import { runCli } from '../../cli/aurelian.ts';
import { SqliteDatabaseManager } from '../../storage/sqlite/SqliteDatabaseManager.ts';
import { AiService } from '../../services/AiService.ts';
import { makeCommand, makeQuery, MockEngine } from '../../testing/MockEngine.ts';

test('AuthManager: passphrase enrollment, HMAC tokens, RBAC scopes, and SecretVault round-trip', async () => {
    let now = 1_700_000_000_000;
    const db = new SqliteDatabaseManager(':memory:');
    db.migrate();

    try {
        const audit = new AuditLog(db);
        const auth = new AuthManager({
            authMode: 'token-required',
            identityRepo: db.collection('auth_identity'),
            secretsRepo: db.collection('secrets'),
            auditLog: audit,
            hmacSecret: 'unit-test-hmac-secret-32-bytes!!',
            now: () => now
        });

        await assert.rejects(() => auth.enroll('short7'), /at least 8 characters/);
        assert.equal(await auth.isInitialized(), false);

        const initRes = await auth.enroll('correct-horse-battery');
        assert.equal(initRes.initialized, true);
        assert.equal(initRes.saltHex.length, 64); // 32-byte salt
        assert.equal(await auth.isInitialized(), true);
        assert.equal(await auth.verifyPassphrase('correct-horse-battery'), true);
        assert.equal(await auth.verifyPassphrase('wrong-passphrase'), false);

        // Token issuance + verification + tamper rejection + expiry
        const token = auth.issueToken('alice', ['read', 'sync'], 5_000);
        const verified = auth.verifyToken(token);
        assert.equal(verified.valid, true);
        assert.equal(verified.claims?.actor, 'alice');
        assert.deepEqual(verified.claims?.scopes, ['read', 'sync']);

        const parts = token.split('.');
        const tamperedPayload = Buffer.from(
            JSON.stringify({
                sub: 'alice',
                actor: 'alice',
                scopes: ['admin'],
                iat: now,
                exp: now + 5_000,
                jti: 'tampered'
            }),
            'utf8'
        ).toString('base64url');
        const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
        assert.equal(auth.verifyToken(tamperedToken).valid, false);
        assert.equal(auth.verifyToken('not.a.valid.token').valid, false);

        // Advance clock past TTL
        now += 6_000;
        const expired = auth.verifyToken(token);
        assert.equal(expired.valid, false);
        assert.match(expired.reason ?? '', /expired/i);

        // RBAC scope enforcement & PermissionGuard
        const freshReadToken = auth.issueToken('reader', ['read'], 10_000);
        const adminToken = auth.issueToken('root', ['admin'], 10_000);
        const readerClaims = auth.verifyToken(freshReadToken).claims!;
        const adminClaims = auth.verifyToken(adminToken).claims!;

        assert.equal(auth.hasScope(readerClaims, 'read'), true);
        assert.equal(auth.hasScope(readerClaims, 'write'), false);
        assert.equal(auth.hasScope(adminClaims, 'plugin'), true);

        auth.grantScopes('bob', ['sync']);
        assert.equal(auth.hasScope('bob', 'sync'), true);
        assert.equal(auth.hasScope('bob', 'write'), false);

        const guard = new PermissionGuard(auth);
        assert.throws(() => guard.require(undefined, 'read'), UnauthorizedError);
        assert.throws(() => guard.require(freshReadToken, 'write'), ForbiddenError);
        assert.equal(guard.require(adminToken, 'sync').actor, 'root');

        auth.setAuthMode('open-local');
        assert.equal(guard.require(undefined, 'write').actor, 'local');

        // SecretVault encrypted round-trip
        await auth.secrets.setSecret('remote-ai-key', 'sk-aurelian-live-987654', 'vault-pass-1234');
        assert.equal(await auth.secrets.hasSecret('remote-ai-key'), true);
        assert.deepEqual(await auth.secrets.listSecretNames(), ['remote-ai-key']);
        assert.equal(
            await auth.secrets.getSecret('remote-ai-key', 'vault-pass-1234'),
            'sk-aurelian-live-987654'
        );
        await assert.rejects(
            () => auth.secrets.getSecret('remote-ai-key', 'wrong-passphrase'),
            VaultIntegrityError
        );
        assert.equal(await auth.secrets.deleteSecret('remote-ai-key'), true);
        assert.equal(await auth.secrets.getSecret('remote-ai-key', 'vault-pass-1234'), null);
    } finally {
        db.close();
    }
});

test('AuditLog: in-memory and SQLite hash chain integrity and tamper detection', () => {
    // In-memory mode
    const memLog = new AuditLog(null);
    assert.equal(memLog.storageMode, 'memory');
    memLog.record({ actor: 'user:1', action: 'login', resource: 'session', outcome: 'success' });
    memLog.record({ actor: 'user:1', action: 'read', resource: 'notes', outcome: 'success', details: { count: 2 } });
    assert.equal(memLog.list().length, 2);
    assert.equal(memLog.list(1).length, 1);
    assert.equal(memLog.list(1)[0]?.action, 'read');
    assert.equal(memLog.verifyChain().valid, true);

    // SQLite mode + tampering detection
    const db = new SqliteDatabaseManager(':memory:');
    db.migrate();
    try {
        const sqlLog = new AuditLog(db);
        assert.equal(sqlLog.storageMode, 'sqlite');
        const e1 = sqlLog.record({ actor: 'cli', action: 'init', resource: 'db', outcome: 'success' });
        const e2 = sqlLog.record({
            actor: 'plugin:calc',
            action: 'load',
            resource: 'plugin:calc',
            outcome: 'success',
            details: { version: '1.0.0' }
        });
        const e3 = sqlLog.record({ actor: 'sync', action: 'push', resource: 'peer-2', outcome: 'success' });

        assert.equal(e2.prevHash, e1.entryHash);
        assert.equal(e3.prevHash, e2.entryHash);
        assert.equal(sqlLog.verifyChain().valid, true);
        assert.equal(sqlLog.verifyChain().count, 3);

        // Tamper with middle row details in SQLite
        db.db.prepare('UPDATE audit_log SET details = ? WHERE seq = ?').run('{"version":"9.9.9"}', e2.seq);
        const tamperedCheck = sqlLog.verifyChain();
        assert.equal(tamperedCheck.valid, false);
        assert.equal(tamperedCheck.brokenAtSeq, e2.seq);

        // Restore details and verify deletion of middle row also breaks chain
        db.db.prepare('UPDATE audit_log SET details = ? WHERE seq = ?').run(JSON.stringify({ version: '1.0.0' }), e2.seq);
        assert.equal(sqlLog.verifyChain().valid, true);

        db.db.prepare('DELETE FROM audit_log WHERE seq = ?').run(e2.seq);
        const deletedCheck = sqlLog.verifyChain();
        assert.equal(deletedCheck.valid, false);
        assert.equal(deletedCheck.brokenAtSeq, e3.seq);

        // Deleting row 1 breaks genesis prevHash check on subsequent row
        const dbRow1 = new SqliteDatabaseManager(':memory:');
        dbRow1.migrate();
        try {
            const log1 = new AuditLog(dbRow1);
            const r1 = log1.record({ actor: 'a', action: 'x', resource: 'r', outcome: 'success' });
            const r2 = log1.record({ actor: 'a', action: 'y', resource: 'r', outcome: 'success' });
            dbRow1.db.prepare('DELETE FROM audit_log WHERE seq = ?').run(r1.seq);
            const check = log1.verifyChain();
            assert.equal(check.valid, false);
            assert.equal(check.brokenAtSeq, r2.seq);
        } finally {
            dbRow1.close();
        }
    } finally {
        db.close();
    }
});

test('PluginManager: SHA-256 verification, capability guards, dynamic Register/Unregister, and MarketplaceRegistry', async () => {
    const kernel = new AurelianKernel();
    kernel.registry.register(new MockEngine({ id: 'core:echo', commandTypes: ['EchoCmd'], queryTypes: ['EchoQry'] }));
    const storage = new StorageService(null);
    const ai = new AiService();
    kernel.services.register(storage);
    kernel.services.register(ai);
    await kernel.boot();

    const audit = new AuditLog(null);
    const pm = new PluginManager({
        kernel,
        storageService: storage,
        aiService: ai,
        auditLog: audit
    });

    const lifecycleEvents: string[] = [];
    kernel.eventBus.subscribe(KernelEvents.EngineRegistered, ev => {
        lifecycleEvents.push(`reg:${(ev.payload as { engineId: string }).engineId}`);
    });
    kernel.eventBus.subscribe(KernelEvents.EngineUnregistered, ev => {
        lifecycleEvents.push(`unreg:${(ev.payload as { engineId: string }).engineId}`);
    });

    const sourceCode = 'export const plugin = () => ({ ok: true });';
    const validSha = sha256Hex(sourceCode);
    const badSha = 'f'.repeat(64);

    // 1. Checksum failure blocks load (fail-closed)
    const badPlugin = definePlugin(
        {
            id: 'plugin:tampered',
            name: 'Tampered Plugin',
            version: '1.0.0',
            sha256: badSha,
            permissions: ['query:read'],
            commands: ['TamperedCmd'],
            queries: []
        },
        () => ({ commands: {} }),
        sourceCode
    );
    await assert.rejects(() => pm.load(badPlugin), PluginIntegrityError);
    assert.equal(kernel.registry.has('plugin:tampered'), false);

    // 2. Capability permissions + undeclared command/query guard + RegisterEngine/UnregisterEngine
    let capturedContext: Parameters<Parameters<typeof definePlugin>[1]>[0] | null = null;
    const goodPlugin = definePlugin(
        {
            id: 'plugin:notes-helper',
            name: 'Notes Helper',
            version: '1.2.0',
            description: 'Local note helper plugin',
            sha256: validSha,
            permissions: ['query:read', 'storage:collection'],
            commands: ['PluginAddNote'],
            queries: ['PluginListNotes']
        },
        ctx => {
            capturedContext = ctx;
            const repo = ctx.collection<{ id: string; text: string }>('notes');
            return {
                commands: {
                    PluginAddNote: async (_cmd, raw) => {
                        const id = String(raw['id'] ?? 'n-1');
                        const text = String(raw['text'] ?? 'hello');
                        await repo.save({ id, text });
                        return { success: true, events: [], output: { id, text } };
                    },
                    // Intentionally undeclared command inside plugin engine to verify wrapper rejects it
                    SneakyUndeclaredCmd: async () => ({ success: true, events: [], output: 'should-fail' })
                },
                queries: {
                    PluginListNotes: async () => ({
                        success: true,
                        output: await repo.getAll()
                    })
                }
            };
        },
        sourceCode
    );

    const loaded = await pm.load(goodPlugin);
    assert.equal(loaded.started, true);
    assert.equal(pm.listLoaded().length, 1);
    assert.ok(kernel.registry.has('plugin:notes-helper'));
    assert.deepEqual(lifecycleEvents, ['reg:plugin:notes-helper']);

    // Allowed command & query work
    const addRes = await kernel.commandBus.dispatch(makeCommand('PluginAddNote', { id: 'p-1', text: 'Plugin note' }));
    assert.equal(addRes.success, true);

    const listRes = await kernel.queryBus.execute(makeQuery('PluginListNotes'));
    assert.equal(listRes.success, true);
    assert.deepEqual(listRes.output, [{ id: 'p-1', text: 'Plugin note' }]);

    // Undeclared command rejected cleanly by wrapper
    const wrappedEngine = kernel.registry.getEngine('plugin:notes-helper')!;
    const sneakyViaBus = await kernel.commandBus.dispatch(makeCommand('SneakyUndeclaredCmd'));
    assert.equal(sneakyViaBus.success, false);
    const sneakyDirect = await wrappedEngine.execute(makeCommand('SneakyUndeclaredCmd'));
    assert.equal(sneakyDirect.success, false);
    assert.ok(sneakyDirect.error instanceof PermissionDeniedError);
    const undeclaredQuery = await wrappedEngine.executeQuery(makeQuery('SecretQuery'));
    assert.equal(undeclaredQuery.success, false);
    assert.ok(undeclaredQuery.error instanceof PermissionDeniedError);

    // Granted vs denied capabilities on PluginContext
    const qOk = await capturedContext!.query('EchoQry', { ping: 1 });
    assert.equal(qOk.success, true);
    await assert.rejects(() => capturedContext!.dispatch('EchoCmd', {}), PermissionDeniedError);
    assert.throws(() => capturedContext!.subscribe('KernelBooted', () => {}), PermissionDeniedError);
    await assert.rejects(
        () => capturedContext!.completeAi({ purpose: 'test', messages: [{ role: 'user', content: 'hi' }] }),
        PermissionDeniedError
    );

    // Unload via UnregisterEngine
    await pm.unload('plugin:notes-helper');
    assert.equal(kernel.registry.has('plugin:notes-helper'), false);
    assert.equal(pm.listLoaded().length, 0);
    assert.deepEqual(lifecycleEvents, ['reg:plugin:notes-helper', 'unreg:plugin:notes-helper']);

    // Marketplace catalog registration, search, checksum verification, and install
    assert.throws(
        () =>
            pm.marketplace.registerListing({
                manifest: {
                    id: 'plugin:bad-market',
                    name: 'Bad Market',
                    version: '1.0.0',
                    sha256: badSha,
                    permissions: [],
                    commands: [],
                    queries: []
                },
                source: sourceCode
            }),
        PluginIntegrityError
    );

    pm.marketplace.registerListing({
        manifest: goodPlugin.manifest,
        source: sourceCode,
        factory: goodPlugin.factory,
        publisher: 'aurelian-core',
        tags: ['notes', 'productivity']
    });
    assert.equal(pm.marketplace.listCatalog().length, 1);
    assert.equal(pm.marketplace.searchCatalog('notes').length, 1);
    assert.equal(pm.marketplace.searchCatalog('nonexistent').length, 0);
    assert.equal(pm.marketplace.verifyListingChecksum('plugin:notes-helper'), true);
    assert.equal(pm.marketplace.verifyListingChecksum('plugin:notes-helper', 'tampered'), false);

    const installed = await pm.installFromMarketplace('plugin:notes-helper');
    assert.equal(installed.manifest.id, 'plugin:notes-helper');
    assert.equal(kernel.registry.has('plugin:notes-helper'), true);

    const deniedAuditEntries = audit.list().filter(e => e.outcome === 'denied');
    assert.ok(deniedAuditEntries.length >= 4);

    await kernel.shutdown();
});

test('SyncService: HLC ordering, offline outbox drain, convergence, and SQLite manual conflict resolution', async () => {
    // 1. HLC monotonic ordering & deterministic tie-breaking by deviceId
    const h1 = nextHlc(null, 'dev-a', 1000);
    const h2 = nextHlc(h1, 'dev-a', 1000);
    const h3 = nextHlc(h2, 'dev-a', 900); // clock regression still advances counter
    assert.equal(h1, '1000:0:dev-a');
    assert.equal(h2, '1000:1:dev-a');
    assert.equal(h3, '1000:2:dev-a');
    assert.equal(compareHlc('1000:0:dev-a', '1000:0:dev-b'), -1);
    assert.equal(compareHlc('1000:0:dev-b', '1000:0:dev-a'), 1);

    const merged = mergeHlc('1000:1:dev-a', '1050:4:dev-b', 'dev-a', 1010);
    assert.equal(merged, '1050:5:dev-a');

    // 2. Two-node SQLite convergence + offline outbox drain + conflict resolution
    const dbA = new SqliteDatabaseManager(':memory:');
    const dbB = new SqliteDatabaseManager(':memory:');
    dbA.migrate();
    dbB.migrate();

    try {
        let clockA = 2000;
        let clockB = 2005;
        const syncA = new SyncService({ deviceId: 'node-a', db: dbA, conflictPolicy: 'manual', now: () => clockA });
        const syncB = new SyncService({ deviceId: 'node-b', db: dbB, conflictPolicy: 'manual', now: () => clockB });

        // Offline outbox drain
        syncA.enqueueOffline({
            collection: 'goals',
            entityId: 'g-outbox',
            op: 'upsert',
            payload: { id: 'g-outbox', title: 'Queued Offline' }
        });
        assert.equal(syncA.listOutbox(false).length, 1);

        // Local repo write on A (domain_records) + tombstone check later
        await dbA.collection<{ id: string; title: string }>('goals').save({ id: 'g-1', title: 'Initial Goal' });
        const push1 = await syncA.pushToPeer(syncB);
        assert.equal(push1.outboxDrained, 1);
        assert.equal(syncA.listOutbox(false).length, 0);
        assert.equal(syncB.getEntity('goals', 'g-outbox')?.['title'], 'Queued Offline');
        assert.equal(syncB.getEntity('goals', 'g-1')?.['title'], 'Initial Goal');

        // Sequential update on B -> pushes cleanly back to A without conflict
        clockB = 2010;
        await dbB.collection<{ id: string; title: string }>('goals').save({ id: 'g-1', title: 'Updated by B' });
        const push2 = await syncB.pushToPeer(syncA);
        assert.equal(push2.applyResult.conflicts.length, 0);
        assert.equal(syncA.getEntity('goals', 'g-1')?.['title'], 'Updated by B');

        // True concurrent offline edits on same ('goals', 'g-1') on A and B -> conflict in manual mode!
        clockA = 3000;
        clockB = 3005;
        await dbA.collection<{ id: string; title: string }>('goals').save({ id: 'g-1', title: 'Branch A' });
        await dbB.collection<{ id: string; title: string }>('goals').save({ id: 'g-1', title: 'Branch B' });

        const pushConflict = await syncA.pushToPeer(syncB);
        assert.equal(pushConflict.applyResult.conflicts.length, 1);
        const conflictsB = syncB.listConflicts('pending');
        assert.equal(conflictsB.length, 1);
        const conflict = conflictsB[0]!;
        assert.equal(conflict.localPayload?.['title'], 'Branch B');
        assert.equal(conflict.remotePayload?.['title'], 'Branch A');

        // Resolve conflict on B using merged payload, re-hydrate B from SQLite, and converge back to A
        clockB = 3010;
        const resolved = syncB.resolveConflict(conflict.id, 'merged', { id: 'g-1', title: 'Merged A+B' });
        assert.equal(resolved.status, 'resolved_merged');
        assert.equal(syncB.listConflicts('pending').length, 0);
        assert.equal(syncB.getEntity('goals', 'g-1')?.['title'], 'Merged A+B');

        const syncBRestarted = new SyncService({ deviceId: 'node-b', db: dbB, conflictPolicy: 'manual', now: () => clockB });
        const pushResolution = await syncBRestarted.pushToPeer(syncA);
        assert.equal(pushResolution.applyResult.conflicts.length, 0);
        assert.equal(syncA.getEntity('goals', 'g-1')?.['title'], 'Merged A+B');

        // Tombstone propagation
        clockA = 3020;
        assert.equal(await dbA.collection('goals').delete('g-1'), true);
        await syncA.pushToPeer(syncB);
        assert.equal(syncB.getEntity('goals', 'g-1'), null);

        // In-memory adapter & LWW mode verification
        const memA = new SyncService({ deviceId: 'mem-a', db: null, conflictPolicy: 'lww', now: () => 4000 });
        const memB = new SyncService({ deviceId: 'mem-b', db: null, conflictPolicy: 'lww', now: () => 4010 });
        await memA.collection<{ id: string; v: string }>('notes').save({ id: 'm1', v: 'from-a' });
        await memB.collection<{ id: string; v: string }>('notes').save({ id: 'm1', v: 'from-b' });
        await memA.pushToPeer(memB);
        await memB.pushToPeer(memA);
        // memB had higher timestamp (4010 > 4000), so LWW converges both to 'from-b'
        assert.equal(memA.getEntity('notes', 'm1')?.['v'], 'from-b');
        assert.equal(memB.getEntity('notes', 'm1')?.['v'], 'from-b');
    } finally {
        dbA.close();
        dbB.close();
    }
});

test('runCli: --help, init, doctor, eval, plugin list, and encrypted backup/restore round-trip', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aurelian-cli-'));
    const dbFile = join(dir, 'vault.db');
    const backupFile = join(dir, 'snapshot.enc.json');
    const restoreDbFile = join(dir, 'restored.db');

    const capture = async (argv: string[]) => {
        const out: string[] = [];
        const err: string[] = [];
        const code = await runCli(argv, {
            cwd: dir,
            stdout: line => out.push(line),
            stderr: line => err.push(line)
        });
        return { code, stdout: out.join('\n'), stderr: err.join('\n') };
    };

    try {
        // --help
        const helpRes = await capture(['--help']);
        assert.equal(helpRes.code, 0);
        assert.ok(helpRes.stdout.includes('AURELIAN OS CLI'));
        assert.ok(helpRes.stdout.includes('doctor'));

        // init rejects weak passphrase
        const weakInit = await capture(['init', '--db', dbFile, '--passphrase', '123']);
        assert.equal(weakInit.code, 1);

        // init succeeds cleanly
        const initRes = await capture(['init', '--db', dbFile, '--passphrase', 'strong-pass-123', '--device', 'cli-node']);
        assert.equal(initRes.code, 0);
        assert.equal(JSON.parse(initRes.stdout).identityInitialized, true);

        // doctor verifies host, SQLite integrity, and audit chain
        const docRes = await capture(['doctor', '--db', dbFile]);
        assert.equal(docRes.code, 0);
        const docJson = JSON.parse(docRes.stdout) as { ok: boolean; database: { integrityOk: boolean; auditChainValid: boolean } };
        assert.equal(docJson.ok, true);
        assert.equal(docJson.database.integrityOk, true);
        assert.equal(docJson.database.auditChainValid, true);

        // Seed a record into vault.db so backup/restore verifies data round-trip
        const db = new SqliteDatabaseManager(dbFile);
        try {
            await db.collection<{ id: string; title: string }>('missions').save({ id: 'm-cli', title: 'Verify CLI Round-Trip' });
        } finally {
            db.close();
        }

        // Encrypted backup
        const backupRes = await capture(['backup', backupFile, '--db', dbFile, '--passphrase', 'backup-secret-99']);
        assert.equal(backupRes.code, 0);
        const encJson = JSON.parse(readFileSync(backupFile, 'utf8')) as { format: string };
        assert.equal(encJson.format, 'aurelian-aes-256-gcm-v1');

        // Restore without passphrase fails cleanly
        const missingPassRestore = await capture(['restore', backupFile, '--db', restoreDbFile]);
        assert.equal(missingPassRestore.code, 1);

        // Restore with passphrase succeeds & preserves data
        const restoreRes = await capture(['restore', backupFile, '--db', restoreDbFile, '--passphrase', 'backup-secret-99']);
        assert.equal(restoreRes.code, 0);

        const restoredDb = new SqliteDatabaseManager(restoreDbFile);
        try {
            const restoredMission = await restoredDb.collection<{ id: string; title: string }>('missions').getById('m-cli');
            assert.equal(restoredMission?.title, 'Verify CLI Round-Trip');
        } finally {
            restoredDb.close();
        }

        // eval & plugin list & sync status
        const evalRes = await capture(['eval']);
        assert.equal(evalRes.code, 0);
        assert.equal(JSON.parse(evalRes.stdout).ok, true);

        const pluginListRes = await capture(['plugin', 'list']);
        assert.equal(pluginListRes.code, 0);
        assert.deepEqual(JSON.parse(pluginListRes.stdout).loaded, []);

        const syncStatusRes = await capture(['sync', 'status', '--db', dbFile]);
        assert.equal(syncStatusRes.code, 0);
        assert.equal(JSON.parse(syncStatusRes.stdout).deviceId, 'cli-node');

        const statusRes = await capture(['status', '--db', dbFile]);
        assert.equal(statusRes.code, 0);
        assert.equal(JSON.parse(statusRes.stdout).ok, true);

        const queryRes = await capture(['query', 'CurrentAgencyScore', '{}']);
        assert.equal(queryRes.code, 0);
        assert.equal(JSON.parse(queryRes.stdout).success, true);

        // Direct CLI execution guard check
        const directOut = execFileSync(
            process.execPath,
            ['--disable-warning=ExperimentalWarning', resolve('src/cli/aurelian.ts'), '--help'],
            { encoding: 'utf8' }
        );
        assert.ok(directOut.includes('AURELIAN OS CLI'));
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
