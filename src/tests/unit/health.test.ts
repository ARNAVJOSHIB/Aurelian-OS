// src/tests/unit/health.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { HealthMonitor } from '../../kernel/core/HealthMonitor.ts';

test('health monitor', async (t) => {
    await t.test('an untracked component is Unknown, not Healthy', () => {
        // Absence of evidence is not evidence of health (MSS Principle 1: truth over comfort).
        const h = new HealthMonitor();
        assert.equal(h.componentHealth('nope').status, 'Unknown');
        assert.equal(h.aggregateStatus(), 'Unknown');
    });

    await t.test('a tracked component with no failures is Healthy', () => {
        const h = new HealthMonitor();
        h.track('a');
        assert.equal(h.componentHealth('a').status, 'Healthy');
        assert.equal(h.aggregateStatus(), 'Healthy');
    });

    await t.test('track is idempotent and does not reset accumulated history', () => {
        const h = new HealthMonitor();
        h.recordFailure('a');
        h.track('a');
        assert.equal(h.componentHealth('a').totalFailures, 1);
    });

    await t.test('one failure is Degraded, three consecutive is Unhealthy', () => {
        const h = new HealthMonitor();
        h.recordFailure('a');
        assert.equal(h.componentHealth('a').status, 'Degraded');
        h.recordFailure('a');
        assert.equal(h.componentHealth('a').status, 'Degraded');
        h.recordFailure('a');
        assert.equal(h.componentHealth('a').status, 'Unhealthy');
    });

    await t.test('a success clears the streak but not the cumulative total', () => {
        const h = new HealthMonitor();
        h.recordFailure('a');
        h.recordFailure('a');
        h.recordSuccess('a');

        const c = h.componentHealth('a');
        assert.equal(c.status, 'Healthy');
        assert.equal(c.consecutiveFailures, 0);
        assert.equal(c.totalFailures, 2, 'history must survive recovery so flapping stays visible');
    });

    await t.test('a success clears the failure detail so stale causes are not reported', () => {
        const h = new HealthMonitor();
        h.recordFailure('a', 'disk full');
        assert.equal(h.componentHealth('a').detail, 'disk full');
        h.recordSuccess('a');
        assert.equal(h.componentHealth('a').detail, undefined);
    });

    await t.test('failure records a timestamp, success does not clear it', () => {
        const h = new HealthMonitor();
        assert.equal(h.componentHealth('a').lastFailureAt, null);
        h.recordFailure('a');
        const at = h.componentHealth('a').lastFailureAt;
        assert.equal(typeof at, 'number');
        h.recordSuccess('a');
        assert.equal(h.componentHealth('a').lastFailureAt, at, 'when it last broke is still true');
    });

    await t.test('aggregate status is worst-wins across components', () => {
        const h = new HealthMonitor();
        h.track('healthy');
        h.recordFailure('degraded');
        assert.equal(h.aggregateStatus(), 'Degraded');

        for (let i = 0; i < 3; i++) h.recordFailure('broken');
        assert.equal(
            h.aggregateStatus(),
            'Unhealthy',
            'a single unhealthy engine makes the capability it owns unavailable'
        );
    });

    await t.test('recovering the worst component recovers the aggregate', () => {
        const h = new HealthMonitor();
        h.track('ok');
        for (let i = 0; i < 3; i++) h.recordFailure('broken');
        assert.equal(h.aggregateStatus(), 'Unhealthy');
        h.recordSuccess('broken');
        assert.equal(h.aggregateStatus(), 'Healthy');
    });

    await t.test('recording an outcome for an unseen component starts tracking it', () => {
        const h = new HealthMonitor();
        h.recordSuccess('a');
        assert.equal(h.componentHealth('a').status, 'Healthy');
        assert.deepEqual(h.allComponentHealth().map(c => c.id), ['a']);
    });

    await t.test('untrack removes the component entirely', () => {
        const h = new HealthMonitor();
        h.recordFailure('a');
        h.untrack('a');
        assert.equal(h.componentHealth('a').status, 'Unknown');
        assert.equal(h.allComponentHealth().length, 0);
    });

    await t.test('allComponentHealth reports every tracked component', () => {
        const h = new HealthMonitor();
        for (const id of ['a', 'b', 'c']) h.track(id);
        assert.deepEqual(h.allComponentHealth().map(c => c.id).sort(), ['a', 'b', 'c']);
    });
});
