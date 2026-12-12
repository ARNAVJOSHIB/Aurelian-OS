// src/tests/unit/lifecycle.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import {
    LifecycleStateMachine,
    IllegalTransitionError
} from '../../kernel/core/LifecycleStateMachine.ts';
import { LEGAL_TRANSITIONS, KernelStates } from '../../kernel/interfaces/index.ts';
import type { KernelState } from '../../kernel/interfaces/index.ts';

const ALL_STATES = Object.values(KernelStates) as KernelState[];

test('lifecycle state machine', async (t) => {
    await t.test('starts in Shutdown', () => {
        assert.equal(new LifecycleStateMachine().state, 'Shutdown');
    });

    await t.test('walks the full happy path of RM-001 §3', () => {
        const m = new LifecycleStateMachine();
        for (const s of ['Booting', 'Configuring', 'Registering', 'Validating', 'Ready'] as const) {
            m.transitionTo(s);
            assert.equal(m.state, s);
        }
    });

    await t.test('rejects every transition absent from the graph', () => {
        // Exhaustive: for each state, every state not in its legal list must be refused.
        for (const from of ALL_STATES) {
            const legal = LEGAL_TRANSITIONS[from];
            for (const to of ALL_STATES) {
                if (legal.includes(to)) continue;
                const m = new LifecycleStateMachine(from);
                assert.throws(
                    () => m.transitionTo(to),
                    IllegalTransitionError,
                    `${from} -> ${to} should be illegal`
                );
                assert.equal(m.state, from, `${from} must be unchanged after a refused transition`);
            }
        }
    });

    await t.test('Shutdown cannot jump straight to Ready', () => {
        const m = new LifecycleStateMachine('Shutdown');
        assert.throws(() => m.transitionTo('Ready'), IllegalTransitionError);
    });

    await t.test('SafeMode is terminal apart from Shutdown', () => {
        assert.deepEqual([...LEGAL_TRANSITIONS.SafeMode], ['Shutdown']);
        const m = new LifecycleStateMachine('SafeMode');
        assert.throws(() => m.transitionTo('Ready'), IllegalTransitionError);
        m.transitionTo('Shutdown');
        assert.equal(m.state, 'Shutdown');
    });

    await t.test('only Ready and Running accept dispatch', () => {
        for (const s of ALL_STATES) {
            const expected = s === 'Ready' || s === 'Running';
            assert.equal(
                new LifecycleStateMachine(s).canDispatch,
                expected,
                `canDispatch in ${s} should be ${expected}`
            );
        }
    });

    await t.test('Paused refuses dispatch but retains a path back to Ready', () => {
        const m = new LifecycleStateMachine('Paused');
        assert.equal(m.canDispatch, false);
        m.transitionTo('Ready');
        assert.equal(m.canDispatch, true);
    });

    await t.test('listeners observe the committed state, not the previous one', () => {
        const m = new LifecycleStateMachine();
        const seen: Array<[KernelState, KernelState, KernelState]> = [];
        m.onTransition((prev, next) => seen.push([prev, next, m.state]));

        m.transitionTo('Booting');

        assert.deepEqual(seen, [['Shutdown', 'Booting', 'Booting']]);
    });

    await t.test('a throwing listener cannot undo the transition or block others', () => {
        const m = new LifecycleStateMachine();
        let secondRan = false;
        m.onTransition(() => { throw new Error('listener exploded'); });
        m.onTransition(() => { secondRan = true; });

        m.transitionTo('Booting');

        assert.equal(m.state, 'Booting');
        assert.equal(secondRan, true);
    });

    await t.test('the transition graph has no unreachable state except the initial one', () => {
        const reachable = new Set<KernelState>(['Shutdown']);
        let grew = true;
        while (grew) {
            grew = false;
            for (const from of [...reachable]) {
                for (const to of LEGAL_TRANSITIONS[from]) {
                    if (!reachable.has(to)) { reachable.add(to); grew = true; }
                }
            }
        }
        for (const s of ALL_STATES) {
            assert.ok(reachable.has(s), `${s} is unreachable from Shutdown`);
        }
    });
});
