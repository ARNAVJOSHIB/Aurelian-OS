// src/tests/unit/agency-engine.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { AgencyEngine } from '../../engines/agency/AgencyEngine.ts';
import {
    ActiveConstraintsQuery,
    AgencyEvents,
    AssessAgencyCommand,
    AssessmentConfidenceQuery,
    CurrentAgencyScoreQuery,
    CurrentAgencyStateQuery,
    EvaluateInterventionCommand,
    HistoricalAgencyTrendQuery,
    RecalculateAgencyCommand,
    RecommendedInterventionsQuery,
    RegisterObservationCommand
} from '../../engines/agency/types.ts';
import type {
    AgencyStateSnapshot,
    Constraint,
    Intervention,
    Observation
} from '../../engines/agency/types.ts';
import { InMemoryRepository } from '../../storage/InMemoryRepository.ts';
import { makeCommand, makeQuery } from '../../testing/MockEngine.ts';

function setupEngine() {
    const stores = {
        observations: new InMemoryRepository<Observation>(),
        assessments: new InMemoryRepository<AgencyStateSnapshot>(),
        constraints: new InMemoryRepository<Constraint>(),
        interventions: new InMemoryRepository<Intervention>()
    };
    return { engine: new AgencyEngine(stores), stores };
}

test('agency engine contract and lifecycle', async (t) => {
    await t.test('claims RFC-002 commands and queries and rejects unknown envelopes', async () => {
        const { engine } = setupEngine();
        for (const type of [
            AssessAgencyCommand,
            EvaluateInterventionCommand,
            RegisterObservationCommand,
            RecalculateAgencyCommand
        ]) {
            assert.equal(engine.canHandle(makeCommand(type)), true);
        }
        assert.equal(engine.canHandle(makeCommand('DeleteUser')), false);

        for (const type of [
            CurrentAgencyStateQuery,
            CurrentAgencyScoreQuery,
            HistoricalAgencyTrendQuery,
            ActiveConstraintsQuery,
            RecommendedInterventionsQuery,
            AssessmentConfidenceQuery
        ]) {
            assert.equal(engine.canHandleQuery(makeQuery(type)), true);
        }
        assert.equal(engine.canHandleQuery(makeQuery('UnknownQuery')), false);

        assert.equal((await engine.execute(makeCommand('Other'))).success, false);
        assert.equal((await engine.executeQuery(makeQuery('Other'))).success, false);
    });

    await t.test('executes full RFC-002 §8 Observe -> Assess -> Recommend -> Await User Action -> Evaluate cycle', async () => {
        const { engine, stores } = setupEngine();

        const obsCmd1 = makeCommand(RegisterObservationCommand, {
            dimension: 'attention',
            signal: 'negative',
            intensity: 0.9,
            summary: 'Fragmented across four simultaneous threads',
            timestamp: 1000
        });
        const obsRes1 = await engine.execute(obsCmd1);
        assert.equal(obsRes1.success, true);
        assert.equal(obsRes1.events[0]?.type, AgencyEvents.ObservationRegistered);
        assert.equal(obsRes1.events[0]?.correlationId, obsCmd1.metadata.correlationId);

        await engine.execute(
            makeCommand(RegisterObservationCommand, {
                dimension: 'attention',
                signal: 'negative',
                intensity: 0.85,
                summary: 'Interrupted repeatedly during deep work',
                timestamp: 2000
            })
        );
        assert.equal(stores.observations.size, 2);

        const assessCmd = makeCommand(AssessAgencyCommand, { focusContext: 'attention' });
        const assessRes = await engine.execute(assessCmd);
        assert.equal(assessRes.success, true);
        const eventTypes = assessRes.events.map(e => e.type);
        assert.ok(eventTypes.includes(AgencyEvents.AgencyAssessed));
        assert.ok(eventTypes.includes(AgencyEvents.InterventionRecommended));
        assert.ok(eventTypes.includes(AgencyEvents.AgencyTrendUpdated));
        for (const ev of assessRes.events) {
            assert.equal(ev.correlationId, assessCmd.metadata.correlationId);
        }

        const interventionsQ = await engine.executeQuery(makeQuery(RecommendedInterventionsQuery));
        const interventions = (interventionsQ.output as { interventions: Intervention[] }).interventions;
        assert.equal(interventions.length, 1);
        const rec = interventions[0]!;
        assert.equal(rec.status, 'recommended');
        assert.equal(rec.advisory, true);
        assert.ok(rec.evidenceIds.length === 2);
        assert.ok(rec.alternatives.length >= 2);

        // Re-assessing without new data must not duplicate pending intervention.
        const secondAssess = await engine.execute(makeCommand(AssessAgencyCommand, {}));
        assert.equal(
            secondAssess.events.filter(e => e.type === AgencyEvents.InterventionRecommended).length,
            0
        );

        // User accepts and then completes intervention with positive outcome.
        const acceptRes = await engine.execute(
            makeCommand(EvaluateInterventionCommand, {
                interventionId: rec.id,
                decision: 'accept',
                note: 'Starting 60m focus block'
            })
        );
        assert.equal(acceptRes.success, true);
        assert.equal(acceptRes.events[0]?.type, AgencyEvents.InterventionAccepted);

        const completeRes = await engine.execute(
            makeCommand(EvaluateInterventionCommand, {
                interventionId: rec.id,
                decision: 'complete',
                outcomeImpact: 0.9,
                note: 'Finished uninterrupted block'
            })
        );
        assert.equal(completeRes.success, true);
        assert.ok(completeRes.events.some(e => e.type === AgencyEvents.InterventionCompleted));
        assert.ok(completeRes.events.some(e => e.type === AgencyEvents.AgencyChanged));

        const constraintsQ = await engine.executeQuery(makeQuery(ActiveConstraintsQuery));
        assert.equal((constraintsQ.output as { constraints: Constraint[] }).constraints.length, 0);
    });

    await t.test('preserves user authority on rejection without score penalty or nag spam', async () => {
        const { engine } = setupEngine();
        await engine.execute(
            makeCommand(RegisterObservationCommand, {
                dimension: 'clarity',
                signal: 'negative',
                intensity: 0.9,
                summary: 'Unclear goal boundaries',
                timestamp: 1000
            })
        );
        await engine.execute(makeCommand(AssessAgencyCommand, {}));

        const scoreBefore = (
            (await engine.executeQuery(makeQuery(CurrentAgencyScoreQuery))).output as { score: number }
        ).score;
        const rec = (
            (await engine.executeQuery(makeQuery(RecommendedInterventionsQuery))).output as {
                interventions: Intervention[];
            }
        ).interventions[0]!;

        const rejectRes = await engine.execute(
            makeCommand(EvaluateInterventionCommand, {
                interventionId: rec.id,
                decision: 'reject',
                note: 'Not appropriate right now'
            })
        );
        assert.equal(rejectRes.success, true);
        assert.equal(rejectRes.events[0]?.type, AgencyEvents.InterventionRejected);

        await engine.execute(makeCommand(RecalculateAgencyCommand, {}));

        const scoreAfter = (
            (await engine.executeQuery(makeQuery(CurrentAgencyScoreQuery))).output as { score: number }
        ).score;
        assert.equal(scoreAfter, scoreBefore, 'rejecting an advisory intervention never penalizes Agency Score');

        const afterList = (
            (await engine.executeQuery(makeQuery(RecommendedInterventionsQuery))).output as {
                interventions: Intervention[];
            }
        ).interventions;
        assert.equal(afterList.length, 1, 'must not immediately nag with a duplicate recommendation');
    });

    await t.test('queries remain strictly read-only', async () => {
        const { engine, stores } = setupEngine();
        await engine.execute(
            makeCommand(RegisterObservationCommand, {
                dimension: 'learning',
                signal: 'positive',
                intensity: 0.8,
                summary: 'Synthesized notes into reusable checklist'
            })
        );

        const countsBefore = {
            obs: stores.observations.size,
            assess: stores.assessments.size,
            constraints: stores.constraints.size,
            interventions: stores.interventions.size
        };

        for (const q of [
            CurrentAgencyStateQuery,
            CurrentAgencyScoreQuery,
            HistoricalAgencyTrendQuery,
            ActiveConstraintsQuery,
            RecommendedInterventionsQuery,
            AssessmentConfidenceQuery
        ]) {
            const res = await engine.executeQuery(makeQuery(q));
            assert.equal(res.success, true);
        }

        assert.deepEqual(
            {
                obs: stores.observations.size,
                assess: stores.assessments.size,
                constraints: stores.constraints.size,
                interventions: stores.interventions.size
            },
            countsBefore
        );
    });

    await t.test('rejects invalid command payloads and illegal intervention transitions cleanly', async () => {
        const { engine } = setupEngine();

        const badDim = await engine.execute(
            makeCommand(RegisterObservationCommand, {
                dimension: 'wealth',
                signal: 'positive',
                summary: 'invalid'
            })
        );
        assert.equal(badDim.success, false);

        const badSummary = await engine.execute(
            makeCommand(RegisterObservationCommand, {
                dimension: 'clarity',
                signal: 'positive',
                summary: '   '
            })
        );
        assert.equal(badSummary.success, false);

        const missingInt = await engine.execute(
            makeCommand(EvaluateInterventionCommand, {
                interventionId: 'does-not-exist',
                decision: 'accept'
            })
        );
        assert.equal(missingInt.success, false);
    });
});
