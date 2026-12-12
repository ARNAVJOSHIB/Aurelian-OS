// src/tests/unit/sqlite-storage.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SqliteDatabaseManager } from '../../storage/sqlite/SqliteDatabaseManager.ts';
import { SqliteRepository } from '../../storage/sqlite/SqliteRepository.ts';
import { KnowledgeSearchIndex } from '../../storage/sqlite/KnowledgeSearchIndex.ts';
import { decryptString, encryptString, VaultIntegrityError } from '../../storage/security/CryptoVault.ts';
import { BackupService } from '../../storage/security/BackupService.ts';

interface MissionRow {
    id: string;
    title: string;
    version: number;
}

test('sqlite database manager and repository', async (t) => {
    await t.test('applies migrations idempotently, checks integrity, and records sync changelog', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'aurelian-sqlite-'));
        const dbPath = join(dir, 'test.db');
        const manager = new SqliteDatabaseManager(dbPath);

        try {
            const first = manager.migrate();
            assert.equal(first.length, 2);
            assert.equal(manager.migrate().length, 0, 'migrations must be idempotent');
            assert.equal(manager.checkIntegrity(), true);

            const repo = new SqliteRepository<MissionRow>(manager, 'missions');
            await repo.save({ id: 'm-1', title: 'Alpha Mission', version: 1 });
            const loaded = await repo.getById('m-1');
            assert.equal(loaded?.title, 'Alpha Mission');

            loaded!.title = 'Mutated Outside';
            assert.equal((await repo.getById('m-1'))?.title, 'Alpha Mission', 'defensive clone required');

            await repo.delete('m-1');
            assert.equal(await repo.getById('m-1'), null);

            const changelog = manager.getChangelog(0);
            assert.equal(changelog.length, 2);
            assert.equal(changelog[0]?.op, 'upsert');
            assert.equal(changelog[1]?.op, 'delete');
        } finally {
            manager.close();
            rmSync(dir, { recursive: true, force: true });
        }
    });

    await t.test('rolls back transactions and savepoints cleanly on error', () => {
        const manager = new SqliteDatabaseManager(':memory:');
        try {
            manager.migrate();
            assert.throws(() => {
                manager.transaction(() => {
                    manager.db
                        .prepare('INSERT INTO missions (id, payload_json, updated_at, version) VALUES (?, ?, ?, ?)')
                        .run('m-fail', '{}', Date.now(), 1);
                    throw new Error('abort tx');
                });
            }, /abort tx/);

            const row = manager.db.prepare('SELECT id FROM missions WHERE id = ?').get('m-fail');
            assert.equal(row, undefined);
        } finally {
            manager.close();
        }
    });

    await t.test('FTS5 search index ranks hits and sanitizes special query characters', () => {
        const manager = new SqliteDatabaseManager(':memory:');
        try {
            manager.migrate();
            const index = new KnowledgeSearchIndex(manager);
            index.upsert({
                id: 'k1',
                title: 'Deep Focus Architecture',
                content: 'Protecting cognitive attention increases long term agency.',
                tags: ['focus', 'agency']
            });
            index.upsert({
                id: 'k2',
                title: 'SQLite Persistence',
                content: 'Local first storage using WAL mode.',
                tags: ['sqlite']
            });

            const hits = index.search('attention agency');
            assert.equal(hits[0]?.id, 'k1');
            assert.doesNotThrow(() => index.search('focus: (test)* "quoted"'));

            index.remove('k1');
            assert.equal(index.search('attention').length, 0);
        } finally {
            manager.close();
        }
    });

    await t.test('AES-256-GCM vault and backup service export and restore into fresh DB', async () => {
        const envelope = encryptString('secret cognitive data', 'strong-passphrase');
        assert.equal(decryptString(envelope, 'strong-passphrase'), 'secret cognitive data');
        assert.throws(() => decryptString(envelope, 'wrong-passphrase'), VaultIntegrityError);

        const tampered = { ...envelope, tagHex: '00'.repeat(16) };
        assert.throws(() => decryptString(tampered, 'strong-passphrase'), VaultIntegrityError);

        const source = new SqliteDatabaseManager(':memory:');
        const target = new SqliteDatabaseManager(':memory:');
        try {
            source.migrate();
            target.migrate();

            const repo = new SqliteRepository<MissionRow>(source, 'missions');
            await repo.save({ id: 'm-99', title: 'Restorable Mission', version: 1 });
            const index = new KnowledgeSearchIndex(source);
            const knwRepo = new SqliteRepository<{ id: string; title: string; content: string; tags: string[] }>(
                source,
                'knowledge_items'
            );
            const item = { id: 'k-99', title: 'Encrypted Insight', content: 'Local ownership first', tags: ['local'] };
            await knwRepo.save(item);
            index.upsert(item);

            const backup = new BackupService();
            const encryptedBackup = backup.exportEncrypted(source, 'vault-pass-123');
            backup.restoreEncrypted(target, encryptedBackup, 'vault-pass-123');

            const restoredMission = await new SqliteRepository<MissionRow>(target, 'missions').getById('m-99');
            assert.equal(restoredMission?.title, 'Restorable Mission');
            const ftsHits = new KnowledgeSearchIndex(target).search('ownership');
            assert.equal(ftsHits[0]?.id, 'k-99');
        } finally {
            source.close();
            target.close();
        }
    });
});
