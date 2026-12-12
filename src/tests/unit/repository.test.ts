// src/tests/unit/repository.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { InMemoryRepository } from '../../storage/InMemoryRepository.ts';

interface SampleEntity {
    id: string;
    label: string;
    nested: { count: number };
}

test('in-memory repository', async (t) => {
    await t.test('saves, retrieves, lists, and deletes entities', async () => {
        const repo = new InMemoryRepository<SampleEntity>();
        assert.equal(repo.size, 0);

        await repo.save({ id: 'a', label: 'alpha', nested: { count: 1 } });
        await repo.save({ id: 'b', label: 'beta', nested: { count: 2 } });

        assert.equal(repo.size, 2);
        assert.equal((await repo.getById('a'))?.label, 'alpha');
        assert.equal(await repo.getById('missing'), null);
        assert.deepEqual((await repo.getAll()).map(x => x.id), ['a', 'b']);

        assert.equal(await repo.delete('a'), true);
        assert.equal(await repo.delete('a'), false);
        assert.equal(repo.size, 1);

        repo.clear();
        assert.equal(repo.size, 0);
        assert.deepEqual(await repo.getAll(), []);
    });

    await t.test('isolates stored state from external mutation via defensive cloning', async () => {
        const repo = new InMemoryRepository<SampleEntity>();
        const original: SampleEntity = { id: 'x', label: 'initial', nested: { count: 10 } };

        await repo.save(original);
        original.label = 'mutated-after-save';
        original.nested.count = 999;

        const fetched = await repo.getById('x');
        assert.equal(fetched?.label, 'initial');
        assert.equal(fetched?.nested.count, 10);

        fetched!.nested.count = 42;
        const refetched = await repo.getAll();
        assert.equal(refetched[0]?.nested.count, 10);
    });

    await t.test('rejects entities without a non-empty id', async () => {
        const repo = new InMemoryRepository<SampleEntity>();
        await assert.rejects(
            () => repo.save({ id: '   ', label: 'bad', nested: { count: 0 } }),
            /non-empty string id/
        );
    });
});
