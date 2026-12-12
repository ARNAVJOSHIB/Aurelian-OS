// src/tests/unit/event-bus.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { LocalEventBus } from '../../kernel/event-bus/LocalEventBus.ts';
import { ValidationError } from '../../kernel/validation/envelope.ts';
import type { Event } from '../../kernel/interfaces/index.ts';

const evt = (type: string, payload: unknown = {}): Event => ({
    id: `e-${type}-${Math.trunc(performance.now() * 1000)}`,
    type,
    payload,
    timestamp: Date.now()
});

test('event bus', async (t) => {
    await t.test('delivers to a subscriber of the matching type', () => {
        const bus = new LocalEventBus();
        const seen: Event[] = [];
        bus.subscribe('Thing', e => seen.push(e));

        bus.publish(evt('Thing', { n: 1 }));

        assert.equal(seen.length, 1);
        assert.deepEqual(seen[0]?.payload, { n: 1 });
    });

    await t.test('does not deliver to subscribers of other types', () => {
        const bus = new LocalEventBus();
        let called = false;
        bus.subscribe('Other', () => { called = true; });
        bus.publish(evt('Thing'));
        assert.equal(called, false);
    });

    await t.test('publishing with no subscribers is a no-op, not an error', () => {
        assert.doesNotThrow(() => new LocalEventBus().publish(evt('Unheard')));
    });

    await t.test('delivers to every subscriber in subscription order (RFC-001 §10)', () => {
        const bus = new LocalEventBus();
        const order: number[] = [];
        bus.subscribe('Thing', () => order.push(1));
        bus.subscribe('Thing', () => order.push(2));
        bus.subscribe('Thing', () => order.push(3));

        bus.publish(evt('Thing'));

        assert.deepEqual(order, [1, 2, 3]);
    });

    await t.test('preserves publication order across multiple events', () => {
        const bus = new LocalEventBus();
        const seen: number[] = [];
        bus.subscribe('Thing', e => seen.push((e.payload as { n: number }).n));

        for (let i = 0; i < 50; i++) bus.publish(evt('Thing', { n: i }));

        assert.deepEqual(seen, Array.from({ length: 50 }, (_, i) => i));
    });

    await t.test('a throwing subscriber does not prevent delivery to the rest', () => {
        const bus = new LocalEventBus();
        const seen: string[] = [];
        bus.subscribe('Thing', () => { seen.push('first'); });
        bus.subscribe('Thing', () => { throw new Error('subscriber exploded'); });
        bus.subscribe('Thing', () => { seen.push('third'); });

        bus.publish(evt('Thing'));

        assert.deepEqual(seen, ['first', 'third']);
        assert.equal(bus.deliveryFailures, 1, 'the failure must be counted, not swallowed');
    });

    await t.test('unsubscribe stops delivery', () => {
        const bus = new LocalEventBus();
        let count = 0;
        const off = bus.subscribe('Thing', () => { count += 1; });

        bus.publish(evt('Thing'));
        off();
        bus.publish(evt('Thing'));

        assert.equal(count, 1);
        assert.equal(bus.subscriberCount('Thing'), 0);
    });

    await t.test('unsubscribe is idempotent and does not evict a different subscriber', () => {
        const bus = new LocalEventBus();
        let a = 0;
        let b = 0;
        const offA = bus.subscribe('Thing', () => { a += 1; });
        bus.subscribe('Thing', () => { b += 1; });

        offA();
        offA(); // calling twice must not remove the surviving subscriber
        bus.publish(evt('Thing'));

        assert.equal(a, 0);
        assert.equal(b, 1, 'the second subscriber must survive a repeated unsubscribe');
    });

    await t.test('subscribing during delivery does not affect the in-flight event', () => {
        const bus = new LocalEventBus();
        let lateCalls = 0;
        bus.subscribe('Thing', () => {
            bus.subscribe('Thing', () => { lateCalls += 1; });
        });

        bus.publish(evt('Thing'));
        assert.equal(lateCalls, 0, 'a subscriber added mid-delivery must not receive that event');

        bus.publish(evt('Thing'));
        assert.ok(lateCalls >= 1, 'but it must receive subsequent events');
    });

    await t.test('unsubscribing during delivery does not cause a subscriber to be skipped', () => {
        const bus = new LocalEventBus();
        const seen: string[] = [];
        // Index shifting is the classic bug here: removing index 0 mid-iteration
        // would skip whoever moves into that slot.
        const off = bus.subscribe('Thing', () => { seen.push('first'); off(); });
        bus.subscribe('Thing', () => { seen.push('second'); });

        bus.publish(evt('Thing'));

        assert.deepEqual(seen, ['first', 'second']);
    });

    await t.test('rejects a malformed event envelope', () => {
        const bus = new LocalEventBus();
        assert.throws(() => bus.publish({ id: '', type: 'x', payload: {}, timestamp: 1 } as Event), ValidationError);
        assert.throws(() => bus.publish({ id: 'x', type: '', payload: {}, timestamp: 1 } as Event), ValidationError);
        assert.throws(() => bus.publish({ id: 'x', type: 'y', payload: {}, timestamp: NaN } as Event), ValidationError);
    });

    await t.test('rejects invalid subscription arguments', () => {
        const bus = new LocalEventBus();
        assert.throws(() => bus.subscribe('', () => {}), TypeError);
        // @ts-expect-error deliberately passing a non-function
        assert.throws(() => bus.subscribe('Thing', 'not a function'), TypeError);
    });
});
