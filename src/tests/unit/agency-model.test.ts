// src/tests/unit/agency-model.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildInterventionForConstraint,
    computeAgencyDimensions,
    computeAgencyTrend,
    computeConfidence,
    deriveAgencyScore,
    identifyConstraints
} from '../../engines/agency/AgencyModel.ts';
import { AGENCY_DIMENSIONS } from '../../engines/agency/types.ts';
import type { AgencyStateSnapshot, Intervention, Observation } from '../../engines/agency/types.ts';

function obs(partial: Partial<Observation> & Pick<Observation, 'id' | 'dimension' | 'signal'>): Observation {
    return {
        intensity: 0.7,
        summary: 'test observation',
        source: 'unit-test',
        tags: [],
        timestamp: 1000,
        ...partial
    };
}

test('agency cognitive model', async (t) => {
    await t.test('returns neutral prior and explicit low confidence when no observations exist', () => {
        const dims = computeAgencyDimensions([], []);
        for (const dim of AGENCY_DIMENSIONS) {
            assert.equal(dims[dim], 0.5);
        }
        assert.equal(deriveAgencyScore(dims), 50);

        const conf = computeConfidence([], []);
        assert.equal(conf.confidence, 0.15);
        assert.deepEqual(conf.coveredDimensions, []);
        assert.deepEqual(conf.missingDimensions, [...AGENCY_DIMENSIONS]);
        assert.ok(conf.uncertaintyNotes.length >= 1);
    });

    await t.test('computes dimensions deterministically regardless of input array ordering', () => {
        const listA: Observation[] = [
            obs({ id: 'o1', dimension: 'attention', signal: 'negative', intensity: 0.9, timestamp: 100 }),
            obs({ id: 'o2', dimension: 'attention', signal: 'positive', intensity: 0.6, timestamp: 200 }),
            obs({ id: 'o3', dimension: 'clarity', signal: 'positive', intensity: 0.8, timestamp: 300 })
        ];
        const listB = [listA[2]!, listA[0]!, listA[1]!];

        assert.deepEqual(computeAgencyDimensions(listA, []), computeAgencyDimensions(listB, []));
        assert.equal(
            deriveAgencyScore(computeAgencyDimensions(listA, [])),
            deriveAgencyScore(computeAgencyDimensions(listB, []))
        );
    });

    await t.test('missing evidence lowers confidence rather than halting (RFC-002 §16)', () => {
        const singleDim = computeConfidence(
            [obs({ id: 'o1', dimension: 'attention', signal: 'positive' })],
            []
        );
        const allDims = computeConfidence(
            AGENCY_DIMENSIONS.map((d, i) => obs({ id: `o-${i}`, dimension: d, signal: 'positive' })),
            []
        );

        assert.ok(allDims.confidence > singleDim.confidence);
        assert.equal(singleDim.missingDimensions.length, 4);
        assert.equal(allDims.missingDimensions.length, 0);
    });

    await t.test('identifies constraints and builds advisory interventions with alternatives and rationale', () => {
        const observations: Observation[] = [
            obs({ id: 'o1', dimension: 'attention', signal: 'negative', intensity: 0.9, timestamp: 100 }),
            obs({ id: 'o2', dimension: 'attention', signal: 'negative', intensity: 0.9, timestamp: 200 })
        ];
        const dims = computeAgencyDimensions(observations, []);
        assert.ok(dims.attention < 0.45);
        assert.ok(deriveAgencyScore(dims) < 50, 'RFC-007 §3.2 bottleneck lowers derived score');

        const constraints = identifyConstraints(dims, observations, 300);
        assert.equal(constraints.length, 1);
        assert.equal(constraints[0]?.code, 'high_cognitive_load');
        assert.deepEqual(constraints[0]?.evidenceIds, ['o1', 'o2']);

        const intervention = buildInterventionForConstraint(constraints[0]!, dims, () => 'int-1', 300);
        assert.ok(intervention !== null);
        assert.equal(intervention.advisory, true);
        assert.ok(intervention.alternatives.length >= 2, 'ADR-003 §5 requires alternatives before selection');
        assert.ok(intervention.rationale.includes('attention'), 'INV-010 requires explicit rationale');
    });

    await t.test('rejected interventions carry zero state or score penalty (ADR-003)', () => {
        const observations: Observation[] = [
            obs({ id: 'o1', dimension: 'execution', signal: 'negative', intensity: 0.85, timestamp: 100 })
        ];
        const rejected: Intervention = {
            id: 'int-rej',
            constraintId: 'c1',
            constraintCode: 'execution_gap',
            targetDimension: 'execution',
            title: 'Test',
            rationale: 'Because',
            evidenceIds: ['o1'],
            alternatives: [],
            status: 'rejected',
            advisory: true,
            recommendedAt: 150,
            decidedAt: 200
        };

        const withoutReject = computeAgencyDimensions(observations, []);
        const withReject = computeAgencyDimensions(observations, [rejected]);
        assert.deepEqual(withReject, withoutReject);
        assert.equal(deriveAgencyScore(withReject), deriveAgencyScore(withoutReject));
    });

    await t.test('positive completed intervention resolves prior negative streak', () => {
        const observations: Observation[] = [
            obs({ id: 'o1', dimension: 'attention', signal: 'negative', intensity: 0.6, timestamp: 100 }),
            obs({ id: 'o2', dimension: 'attention', signal: 'negative', intensity: 0.6, timestamp: 200 })
        ];
        const completed: Intervention = {
            id: 'int-done',
            constraintId: 'c1',
            constraintCode: 'high_cognitive_load',
            targetDimension: 'attention',
            title: 'Protect block',
            rationale: 'Because',
            evidenceIds: ['o1', 'o2'],
            alternatives: [],
            status: 'completed',
            advisory: true,
            recommendedAt: 210,
            decidedAt: 220,
            completedAt: 300,
            outcomeImpact: 0.9
        };

        const dims = computeAgencyDimensions(observations, [completed]);
        assert.ok(dims.attention >= 0.45);
        const constraints = identifyConstraints(dims, observations, 350, [completed]);
        assert.equal(constraints.length, 0);
    });

    await t.test('computes historical trend accurately', () => {
        const baseDims = computeAgencyDimensions([], []);
        const snap = (id: string, score: number, assessedAt: number): AgencyStateSnapshot => ({
            id,
            status: 'evolving',
            dimensions: baseDims,
            derivedScore: score,
            confidence: 0.5,
            coveredDimensions: ['attention'],
            missingDimensions: ['clarity', 'execution', 'learning', 'autonomy'],
            uncertaintyNotes: [],
            observationCount: 1,
            assessedAt
        });

        assert.equal(computeAgencyTrend([snap('a', 50, 1)]).trend, 'insufficient_data');
        assert.equal(computeAgencyTrend([snap('a', 50, 1), snap('b', 56, 2)]).trend, 'improving');
        assert.equal(computeAgencyTrend([snap('a', 56, 1), snap('b', 50, 2)]).trend, 'declining');
        assert.equal(computeAgencyTrend([snap('a', 50, 1), snap('b', 51, 2)]).trend, 'stable');
    });
});
