// src/kernel/event-bus/LocalEventBus.ts

import type { EventBus, Event, Unsubscribe } from '../interfaces/index.ts';
import { assertValidEvent } from '../validation/envelope.ts';
import { FailureLog } from '../diagnostics/FailureLog.ts';

export class LocalEventBus implements EventBus {
    readonly #subscribers = new Map<string, Array<(event: Event) => void>>();

    /**
     * Isolated subscriber failures. Recorded rather than printed: the kernel cannot
     * assume a console exists, and a failure routed through stderr is invisible to every
     * consumer of the platform. See `diagnostics/FailureLog.ts`.
     */
    readonly failures: FailureLog;

    /** Count of subscriber callbacks that threw. Surfaced as `failedEvents` in metrics. */
    #deliveryFailures = 0;

    constructor(failures: FailureLog = new FailureLog()) {
        this.failures = failures;
    }

    get deliveryFailures(): number {
        return this.#deliveryFailures;
    }

    subscribe(eventType: string, callback: (event: Event) => void): Unsubscribe {
        if (typeof eventType !== 'string' || eventType.trim().length === 0) {
            throw new TypeError('eventType must be a non-empty string.');
        }
        if (typeof callback !== 'function') {
            throw new TypeError('callback must be a function.');
        }

        let list = this.#subscribers.get(eventType);
        if (!list) {
            list = [];
            this.#subscribers.set(eventType, list);
        }
        list.push(callback);

        let active = true;
        return () => {
            // Idempotent: calling the returned function twice must not remove a
            // later subscriber that happens to occupy the same index.
            if (!active) return;
            active = false;
            const current = this.#subscribers.get(eventType);
            if (!current) return;
            const idx = current.indexOf(callback);
            if (idx !== -1) current.splice(idx, 1);
            if (current.length === 0) this.#subscribers.delete(eventType);
        };
    }

    /**
     * Publishes to every subscriber of the event type.
     *
     * RFC-001 §10 guarantees ordered delivery within a local runtime and delivery to
     * every registered subscriber. Both require iterating a snapshot: a subscriber that
     * subscribes or unsubscribes during delivery must not change who receives *this*
     * event, and must not cause a subscriber to be skipped by index shifting.
     *
     * A throwing subscriber is isolated and does not prevent delivery to the rest
     * (RFC-001 §11 failure isolation).
     */
    publish(event: Event): void {
        assertValidEvent(event);

        const callbacks = this.#subscribers.get(event.type);
        if (!callbacks || callbacks.length === 0) return;

        for (const callback of [...callbacks]) {
            try {
                callback(event);
            } catch (err) {
                this.#deliveryFailures += 1;
                this.failures.record(`event:${event.type}`, err);
            }
        }
    }

    subscriberCount(eventType: string): number {
        return this.#subscribers.get(eventType)?.length ?? 0;
    }
}
