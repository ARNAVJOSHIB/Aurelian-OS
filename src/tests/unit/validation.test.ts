// src/tests/unit/validation.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import {
    validateCommand,
    validateQuery,
    validateEvent,
    assertValidCommand,
    ValidationError
} from '../../kernel/validation/envelope.ts';
import { makeCommand, makeQuery } from '../../testing/MockEngine.ts';

test('envelope validation', async (t) => {
    await t.test('accepts a well formed command', () => {
        assert.deepEqual(validateCommand(makeCommand('DoThing')), []);
    });

    await t.test('accepts a well formed query', () => {
        assert.deepEqual(validateQuery(makeQuery('GetThing')), []);
    });

    await t.test('accepts a well formed event', () => {
        assert.deepEqual(
            validateEvent({ id: 'e1', type: 'Thing', payload: {}, timestamp: Date.now() }),
            []
        );
    });

    await t.test('a payload of undefined is legal; the kernel is domain agnostic', () => {
        const cmd = makeCommand('DoThing');
        cmd.payload = undefined;
        assert.deepEqual(validateCommand(cmd), []);
    });

    await t.test('rejects non-objects', () => {
        for (const bad of [null, undefined, 'cmd', 42, [], true]) {
            assert.equal(validateCommand(bad).length, 1, `should reject ${String(bad)}`);
        }
    });

    await t.test('rejects a missing or blank id', () => {
        const cmd = makeCommand('DoThing');
        assert.ok(validateCommand({ ...cmd, id: '' }).some(p => p.includes('id')));
        assert.ok(validateCommand({ ...cmd, id: '   ' }).some(p => p.includes('id')));
        assert.ok(validateCommand({ ...cmd, id: 123 }).some(p => p.includes('id')));
    });

    await t.test('rejects a missing type', () => {
        const cmd = makeCommand('DoThing');
        assert.ok(validateCommand({ ...cmd, type: '' }).some(p => p.includes('type')));
    });

    await t.test('rejects malformed metadata', () => {
        const cmd = makeCommand('DoThing');
        assert.ok(validateCommand({ ...cmd, metadata: null }).some(p => p.includes('metadata')));
        assert.ok(
            validateCommand({ ...cmd, metadata: { ...cmd.metadata, correlationId: '' } })
                .some(p => p.includes('correlationId'))
        );
        assert.ok(
            validateCommand({ ...cmd, metadata: { ...cmd.metadata, source: '' } })
                .some(p => p.includes('source'))
        );
    });

    await t.test('rejects NaN and Infinity timestamps, which pass a naive typeof check', () => {
        const cmd = makeCommand('DoThing');
        for (const bad of [NaN, Infinity, -Infinity, -1]) {
            assert.ok(
                validateCommand({ ...cmd, metadata: { ...cmd.metadata, createdAt: bad } })
                    .some(p => p.includes('createdAt')),
                `should reject createdAt=${String(bad)}`
            );
        }
    });

    await t.test('reports every problem, not just the first', () => {
        const problems = validateCommand({ id: '', type: '', metadata: null });
        assert.ok(problems.length >= 3, `expected multiple problems, got ${problems.length}`);
    });

    await t.test('an absent optional causationId is legal, but a blank one is not', () => {
        const cmd = makeCommand('DoThing');
        assert.deepEqual(validateCommand(cmd), []);
        assert.ok(
            validateCommand({ ...cmd, metadata: { ...cmd.metadata, causationId: '' } })
                .some(p => p.includes('causationId'))
        );
    });

    await t.test('assert helpers throw ValidationError carrying every problem', () => {
        assert.throws(
            () => assertValidCommand({ id: '', type: '' }),
            (err: unknown) => {
                assert.ok(err instanceof ValidationError);
                assert.ok(err.problems.length >= 2);
                assert.match(err.message, /Invalid command/);
                return true;
            }
        );
    });
});
