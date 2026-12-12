// src/kernel/diagnostics/FailureLog.ts
//
// A bounded, in-memory record of isolated failures.
//
// The kernel isolates failures rather than propagating them (RFC-001 §11), which creates
// an obligation: something that is swallowed must still be knowable, or the platform is
// lying by omission (MSS Principle 1, truth over comfort).
//
// The Alpha 0.0.1 kernel discharged that obligation with `console.error`. That is wrong
// on two counts. It makes the kernel depend on a console existing — untrue on desktop,
// mobile, and in a test runner where 5000 isolated failures become 50000 lines of noise —
// and it routes observability through a channel outside the kernel's own surface, so no
// consumer can subscribe to it, aggregate it, or assert on it.
//
// This is deliberately not an event on the event bus: a subscriber to a delivery-failure
// event could itself throw, and publishing the resulting failure would recurse.
//
// The log is bounded because an unbounded one is a memory leak triggered precisely when
// the platform is already unwell.

/** Default number of failures retained. Enough to see a pattern, small enough to be free. */
const DEFAULT_CAPACITY = 32;

export interface FailureRecord {
    /** Where the failure happened, e.g. `event:KernelStateChanged` or `lifecycle:listener`. */
    readonly source: string;
    readonly message: string;
    readonly at: number;
}

/** Optional sink for callers that want failures streamed rather than polled. */
export type FailureReporter = (record: FailureRecord) => void;

export class FailureLog {
    readonly #capacity: number;
    readonly #records: FailureRecord[] = [];

    #total = 0;
    #reporter: FailureReporter | null = null;

    constructor(capacity: number = DEFAULT_CAPACITY) {
        if (!Number.isInteger(capacity) || capacity < 1) {
            throw new TypeError('FailureLog capacity must be a positive integer.');
        }
        this.#capacity = capacity;
    }

    /**
     * Installs a sink. Passing `null` removes it.
     *
     * A throwing reporter is ignored: the whole point of this class is that a failure in
     * the reporting of a failure cannot escalate.
     */
    setReporter(reporter: FailureReporter | null): void {
        this.#reporter = reporter;
    }

    record(source: string, error: unknown): void {
        const entry: FailureRecord = {
            source,
            message: error instanceof Error ? error.message : String(error),
            at: Date.now()
        };

        this.#total += 1;
        this.#records.push(entry);
        if (this.#records.length > this.#capacity) this.#records.shift();

        if (this.#reporter !== null) {
            try {
                this.#reporter(entry);
            } catch {
                // Intentionally empty. See setReporter().
            }
        }
    }

    /** Total failures ever recorded, including those evicted from the buffer. */
    get total(): number {
        return this.#total;
    }

    /** The most recent failures, oldest first. A snapshot, not a live view. */
    recent(): readonly FailureRecord[] {
        return [...this.#records];
    }

    clear(): void {
        this.#records.length = 0;
        this.#total = 0;
    }
}
