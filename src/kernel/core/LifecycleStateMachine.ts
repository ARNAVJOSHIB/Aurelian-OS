// src/kernel/core/LifecycleStateMachine.ts
//
// Enforces the transition graph of RM-001 §3.1.
//
// The graph lives in `interfaces/index.ts` as data (LEGAL_TRANSITIONS) rather than
// as control flow here, so the specification and the guard cannot drift apart:
// there is exactly one place to change when the graph changes.

import type { KernelState } from '../interfaces/index.ts';
import { LEGAL_TRANSITIONS, DISPATCHABLE_STATES } from '../interfaces/index.ts';
import { FailureLog } from '../diagnostics/FailureLog.ts';

export class IllegalTransitionError extends Error {
    readonly from: KernelState;
    readonly to: KernelState;

    constructor(from: KernelState, to: KernelState) {
        const legal = LEGAL_TRANSITIONS[from];
        super(
            `Illegal kernel state transition ${from} -> ${to}. ` +
            `Legal transitions from ${from}: ${legal.length > 0 ? legal.join(', ') : '(none)'}.`
        );
        this.name = 'IllegalTransitionError';
        this.from = from;
        this.to = to;
    }
}

export type TransitionListener = (previous: KernelState, next: KernelState) => void;

export class LifecycleStateMachine {
    #state: KernelState;
    readonly #listeners: TransitionListener[] = [];

    /** Isolated listener failures. Retained here rather than written to a console. */
    readonly failures: FailureLog;

    constructor(initial: KernelState = 'Shutdown', failures: FailureLog = new FailureLog()) {
        this.#state = initial;
        this.failures = failures;
    }

    get state(): KernelState {
        return this.#state;
    }

    /** True when the kernel will accept command and query dispatch (RM-001 §2). */
    get canDispatch(): boolean {
        return DISPATCHABLE_STATES.includes(this.#state);
    }

    canTransitionTo(next: KernelState): boolean {
        return LEGAL_TRANSITIONS[this.#state].includes(next);
    }

    /**
     * Applies a transition, or throws if the graph forbids it.
     *
     * Listeners are invoked after the state has been committed, so a listener that
     * reads `state` observes the new value. A throwing listener is isolated: it
     * cannot prevent the transition or block other listeners, since the transition
     * has already happened and RFC-001 §12 requires observability not to alter behaviour.
     */
    transitionTo(next: KernelState): void {
        if (!this.canTransitionTo(next)) {
            throw new IllegalTransitionError(this.#state, next);
        }

        const previous = this.#state;
        this.#state = next;

        for (const listener of this.#listeners) {
            try {
                listener(previous, next);
            } catch (err) {
                this.failures.record(`lifecycle:${previous}->${next}`, err);
            }
        }
    }

    onTransition(listener: TransitionListener): void {
        this.#listeners.push(listener);
    }
}
