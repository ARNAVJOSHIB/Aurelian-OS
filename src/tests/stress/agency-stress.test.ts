// src/tests/stress/agency-stress.test.ts
//
// Stress and determinism validation for AgencyEngine running inside AurelianKernel.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianRuntime } from '../../interaction/AurelianRuntime.ts';
import {
    AGENCY_DIMENSIONS,
    AssessAgencyCommand,
    CurrentAgencyScoreQuery,
    CurrentAgencyStateQuery,
    RegisterObservationCommand
} from '../../engines/agency/types.ts';
import type { RegisterObservationInput } from '../../engines/agency/types.ts';

test('agency engine under sustained and concurrent load', async (t) => {
    await t.test('processes 1000 observations and concurrent queries deterministically with zero failures', async () => {
        const runtime = new AurelianRuntime();
        await runtime.boot();

        const start = performance.now();
        const inputs: RegisterObservationInput[] = Array.from({ length: 1000 }, (_, i) => ({
            dimension: AGENCY_DIMENSIONS[i % AGENCY_DIMENSIONS.length]!,
            signal: i % 3 === 0 ? 'negative' : 'positive',
            intensity: 0.4 + ((i % 5) * 0.1),
            summary: `Observation ${i}`,
            timestamp: 10_000 + i
        }));

        for (let i = 0; i < inputs.length; i++) {
            const res = await runtime.dispatchIntent(RegisterObservationCommand, inputs[i]);
            assert.equal(res.success, true);
            if ((i + 1) % 250 === 0) {
                const assessRes = await runtime.dispatchIntent(AssessAgencyCommand, {});
                assert.equal(assessRes.success, true);
            }
        }

        const queryResults = await Promise.all(
            Array.from({ length: 200 }, (_, i) =>
                runtime.query(i % 2 === 0 ? CurrentAgencyScoreQuery : CurrentAgencyStateQuery)
            )
        );
        assert.ok(queryResults.every(q => q.success));

        const elapsedMs = performance.now() - start;
        assert.ok(elapsedMs < 10_000, `1000 SQLite observations + 200 queries took ${elapsedMs.toFixed(1)}ms`);

        const metrics = runtime.kernel.getMetrics();
        assert.equal(metrics.commandsProcessed, 1004);
        assert.equal(metrics.queriesProcessed, 200);
        assert.equal(metrics.failedCommands, 0);
        assert.equal(metrics.failedQueries, 0);
        assert.equal(metrics.engineFailures, 0);
        assert.equal(metrics.isolatedFailures, 0);
        assert.equal(runtime.kernel.state, 'Ready');
        assert.equal(runtime.kernel.getHealth().status, 'Healthy');

        const scoreA = (await runtime.query(CurrentAgencyScoreQuery)).output as {
            score: number;
            confidence: number;
            dimensions: Record<string, number>;
        };

        runtime.disposeListeners();
        await runtime.shutdown();

        // Determinism check: replay the exact same observation stream on a fresh runtime.
        const replay = new AurelianRuntime();
        await replay.boot();
        for (const item of inputs) {
            await replay.dispatchIntent(RegisterObservationCommand, item);
        }
        await replay.dispatchIntent(AssessAgencyCommand, {});
        const scoreB = (await replay.query(CurrentAgencyScoreQuery)).output as typeof scoreA;

        assert.equal(scoreB.score, scoreA.score);
        assert.equal(scoreB.confidence, scoreA.confidence);
        assert.deepEqual(scoreB.dimensions, scoreA.dimensions);

        replay.disposeListeners();
        await replay.shutdown();
    });
});
