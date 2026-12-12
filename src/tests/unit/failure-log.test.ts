// src/tests/unit/failure-log.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { FailureLog } from '../../kernel/diagnostics/FailureLog.ts';

test('failure log', async (t) => {
    await t.test('starts empty', () => {
        const log = new FailureLog();
        assert.equal(log.total, 0);
        assert.deepEqual(log.recent(), []);
    });

    await t.test('records the message, source and time of a failure', () => {
        const log = new FailureLog();
        log.record('event:Thing', new Error('boom'));

        const [entry] = log.recent();
        assert.equal(entry?.source, 'event:Thing');
        assert.equal(entry?.message, 'boom');
        assert.equal(typeof entry?.at, 'number');
        assert.equal(log.total, 1);
    });

    await t.test('accepts a thrown non-Error without losing the information', () => {
        // Anything can be thrown in JavaScript; a diagnostic channel that only handles
        // Error would silently drop exactly the weirdest failures.
        const log = new FailureLog();
        log.record('s', 'a bare string');
        log.record('s', 42);
        log.record('s', null);
        assert.deepEqual(log.recent().map(r => r.message), ['a bare string', '42', 'null']);
    });

    await t.test('retains only the most recent entries but counts every one', () => {
        const log = new FailureLog(3);
        for (let i = 0; i < 10; i++) log.record('s', new Error(`e${i}`));

        assert.equal(log.total, 10, 'the count must not be capped by the buffer');
        assert.deepEqual(log.recent().map(r => r.message), ['e7', 'e8', 'e9']);
    });

    await t.test('a bounded buffer cannot grow without limit under sustained failure', () => {
        const log = new FailureLog(8);
        for (let i = 0; i < 100_000; i++) log.record('s', new Error('e'));
        assert.equal(log.recent().length, 8);
        assert.equal(log.total, 100_000);
    });

    await t.test('recent() is a snapshot that cannot corrupt the log', () => {
        const log = new FailureLog();
        log.record('s', new Error('e'));
        const snapshot = log.recent() as Array<unknown>;
        snapshot.pop();
        assert.equal(log.recent().length, 1);
    });

    await t.test('rejects a nonsensical capacity', () => {
        assert.throws(() => new FailureLog(0), TypeError);
        assert.throws(() => new FailureLog(-1), TypeError);
        assert.throws(() => new FailureLog(1.5), TypeError);
    });

    await t.test('a reporter receives each failure as it happens', () => {
        const log = new FailureLog();
        const seen: string[] = [];
        log.setReporter(r => seen.push(r.message));

        log.record('s', new Error('first'));
        log.record('s', new Error('second'));

        assert.deepEqual(seen, ['first', 'second']);
    });

    await t.test('a throwing reporter cannot escalate the failure it is reporting', () => {
        const log = new FailureLog();
        log.setReporter(() => { throw new Error('reporter exploded'); });

        assert.doesNotThrow(() => log.record('s', new Error('original')));
        assert.equal(log.total, 1, 'the record must still be kept');
        assert.equal(log.recent()[0]?.message, 'original');
    });

    await t.test('a reporter can be removed', () => {
        const log = new FailureLog();
        let calls = 0;
        log.setReporter(() => { calls += 1; });
        log.record('s', new Error('e'));
        log.setReporter(null);
        log.record('s', new Error('e'));
        assert.equal(calls, 1);
    });

    await t.test('clear resets both the buffer and the count', () => {
        const log = new FailureLog();
        log.record('s', new Error('e'));
        log.clear();
        assert.equal(log.total, 0);
        assert.deepEqual(log.recent(), []);
    });
});
