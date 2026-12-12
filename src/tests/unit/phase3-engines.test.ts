// src/tests/unit/phase3-engines.test.ts
// Unit, persistence, determinism, Kernel bus, and ARCH-000 §8 boundary tests
// for the 8 Phase 3 Core Engines (RFC-010 §2, SDD-005).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { StorageService } from '../../services/StorageService.ts';
import { InMemoryRepository } from '../../storage/InMemoryRepository.ts';
import { makeCommand, makeQuery } from '../../testing/MockEngine.ts';

import {
    AddLearningTopicCommand,
    LearningEngine,
    LearningEvents,
    LearningProgressQuery,
    RecordPracticeSessionCommand,
    ReviewRecallItemCommand
} from '../../engines/learning/LearningEngine.ts';
import type { LearningTopic, PracticeSession } from '../../engines/learning/LearningEngine.ts';

import {
    CreateExperimentCommand,
    EvolutionEngine,
    EvolutionEvents,
    EvolutionSummaryQuery,
    LogExperimentResultCommand,
    RecordHabitTickCommand
} from '../../engines/evolution/EvolutionEngine.ts';

import {
    HealthEngine,
    HealthEvents,
    HealthStatusQuery,
    LogHealthMetricCommand,
    LogRecoveryCheckCommand
} from '../../engines/health/HealthEngine.ts';

import {
    FinanceEngine,
    FinanceEvents,
    FinanceOverviewQuery,
    RecordFinanceEntryCommand,
    SetReserveSnapshotCommand
} from '../../engines/finance/FinanceEngine.ts';

import {
    LogRelationshipTouchCommand,
    RelationshipEngine,
    RelationshipEvents,
    RelationshipNetworkQuery,
    UpsertContactCommand
} from '../../engines/relationship/RelationshipEngine.ts';

import {
    CheckValueAlignmentCommand,
    DefineCoreValueCommand,
    IdentityCharterQuery,
    IdentityEngine,
    IdentityEvents
} from '../../engines/identity/IdentityEngine.ts';

import {
    EvaluateOperatingRulesCommand,
    ListOperatingRulesQuery,
    RulesEngine,
    RulesEvents,
    UpsertOperatingRuleCommand
} from '../../engines/rules/RulesEngine.ts';

import {
    ListSimulationsQuery,
    RunCounterfactualSimulationCommand,
    SimulationEngine,
    SimulationEvents
} from '../../engines/simulation/SimulationEngine.ts';

test('LearningEngine tracks topics, practice, spaced recall, mastery, and rejections', async () => {
    const a = new LearningEngine();
    const b = new LearningEngine();
    assert.equal(a.id, 'engine:learning');

    assert.equal((await a.execute(makeCommand(AddLearningTopicCommand, { title: '   ' }))).success, false);
    assert.equal((await a.execute(makeCommand(RecordPracticeSessionCommand, { topicId: 'missing', durationMinutes: 30 }))).success, false);
    assert.equal((await a.execute(makeCommand(RecordPracticeSessionCommand, { topicId: 'x', durationMinutes: -10 }))).success, false);
    assert.equal((await a.execute(makeCommand(ReviewRecallItemCommand, { topicId: 'x' }))).success, false);
    assert.equal((await a.execute(makeCommand('UnknownCmd'))).success, false);
    assert.equal((await a.executeQuery(makeQuery('UnknownQuery'))).success, false);

    const addA = await a.execute(makeCommand(AddLearningTopicCommand, { title: 'Distributed Consensus', domain: 'systems', initialMastery: 0.1 }));
    const addB = await b.execute(makeCommand(AddLearningTopicCommand, { title: 'Distributed Consensus', domain: 'systems', initialMastery: 0.1 }));
    assert.equal(addA.success, true);
    assert.equal(addA.events[0]?.type, LearningEvents.LearningTopicAdded);
    const idA = (addA.output as LearningTopic).id;
    const idB = (addB.output as LearningTopic).id;

    const pracA = await a.execute(makeCommand(RecordPracticeSessionCommand, { topicId: idA, durationMinutes: 60, intensity: 0.8, quality: 0.9 }));
    const pracB = await b.execute(makeCommand(RecordPracticeSessionCommand, { topicId: idB, durationMinutes: 60, intensity: 0.8, quality: 0.9 }));
    assert.equal(pracA.success, true);
    assert.equal(pracA.events[0]?.type, LearningEvents.PracticeSessionRecorded);
    assert.equal((pracA.output as { topic: LearningTopic }).topic.mastery, (pracB.output as { topic: LearningTopic }).topic.mastery);

    const rev1 = await a.execute(makeCommand(ReviewRecallItemCommand, { topicId: idA, quality: 0.9 }));
    assert.equal(rev1.success, true);
    assert.equal(rev1.events[0]?.type, LearningEvents.RecallReviewed);
    const mAfterSuccess = (rev1.output as LearningTopic).mastery;
    assert.ok(mAfterSuccess > 0.2);

    const rev2 = await a.execute(makeCommand(ReviewRecallItemCommand, { topicId: idA, recalled: true }));
    assert.equal((rev2.output as LearningTopic).intervalDays, 3);

    // Lapse drops interval back to 1 and reduces mastery
    const lapse = await a.execute(makeCommand(ReviewRecallItemCommand, { topicId: idA, recalled: false }));
    assert.equal((lapse.output as LearningTopic).intervalDays, 1);
    assert.ok((lapse.output as LearningTopic).mastery < (rev2.output as LearningTopic).mastery);

    const progress = await a.executeQuery(makeQuery(LearningProgressQuery));
    assert.equal(progress.success, true);
    const out = progress.output as { totalTopics: number; totalPracticeMinutes: number; totalRecallReviews: number; recallSuccessRate: number };
    assert.equal(out.totalTopics, 1);
    assert.equal(out.totalPracticeMinutes, 60);
    assert.equal(out.totalRecallReviews, 3);
    assert.equal(out.recallSuccessRate, 0.667);
});

test('EvolutionEngine manages experiments, evaluation verdicts, and habit streaks', async () => {
    const engine = new EvolutionEngine();
    assert.equal(engine.id, 'engine:evolution');

    assert.equal((await engine.execute(makeCommand(CreateExperimentCommand, { hypothesis: '', intervention: 'walk' }))).success, false);
    assert.equal((await engine.execute(makeCommand(LogExperimentResultCommand, { experimentId: 'missing', outcomeScore: 0.8 }))).success, false);
    assert.equal((await engine.execute(makeCommand(LogExperimentResultCommand, { experimentId: 'x', outcomeScore: Number.NaN }))).success, false);

    const created = await engine.execute(makeCommand(CreateExperimentCommand, {
        hypothesis: 'Morning sunlight improves deep focus',
        intervention: '20m outdoor walk before desk work',
        targetDays: 7
    }));
    assert.equal(created.success, true);
    assert.equal(created.events[0]?.type, EvolutionEvents.ExperimentCreated);
    const expId = (created.output as { id: string }).id;

    await engine.execute(makeCommand(LogExperimentResultCommand, { experimentId: expId, outcomeScore: 0.85 }));
    await engine.execute(makeCommand(LogExperimentResultCommand, { experimentId: expId, outcomeScore: 0.8 }));
    const eval3 = await engine.execute(makeCommand(LogExperimentResultCommand, { experimentId: expId, outcomeScore: 0.9 }));
    assert.equal(eval3.success, true);
    assert.equal(eval3.events[0]?.type, EvolutionEvents.ExperimentEvaluated);
    assert.equal((eval3.output as { status: string; verdict: string }).status, 'validated');
    assert.equal((eval3.output as { verdict: string }).verdict, 'adopt');

    // Habit ticks with explicit dateKey idempotency and streak calculation
    await engine.execute(makeCommand(RecordHabitTickCommand, { name: 'Deliberate Walk', dateKey: '2026-11-27', completed: true }));
    await engine.execute(makeCommand(RecordHabitTickCommand, { name: 'Deliberate Walk', dateKey: '2026-11-28', completed: true }));
    await engine.execute(makeCommand(RecordHabitTickCommand, { name: 'Deliberate Walk', dateKey: '2026-11-29', completed: false }));
    const tick4 = await engine.execute(makeCommand(RecordHabitTickCommand, { name: 'Deliberate Walk', dateKey: '2026-11-30', completed: true }));
    assert.equal(tick4.success, true);
    assert.equal(tick4.events[0]?.type, EvolutionEvents.HabitTickRecorded);
    const habit = tick4.output as { totalTicks: number; completedTicks: number; currentStreak: number; bestStreak: number };
    assert.equal(habit.totalTicks, 4);
    assert.equal(habit.completedTicks, 3);
    assert.equal(habit.currentStreak, 1);
    assert.equal(habit.bestStreak, 2);

    const summary = await engine.executeQuery(makeQuery(EvolutionSummaryQuery));
    const sOut = summary.output as { validatedExperiments: number; averageHabitAdherence: number; adaptabilityScore: number };
    assert.equal(sOut.validatedExperiments, 1);
    assert.equal(sOut.averageHabitAdherence, 0.75);
    assert.ok(sOut.adaptabilityScore > 0.8);
});

test('HealthEngine computes recovery capacity, burnout risk, and emits RecoveryAlertRaised >= 0.7', async () => {
    const engine = new HealthEngine();
    assert.equal(engine.id, 'engine:health');

    assert.equal((await engine.execute(makeCommand(LogHealthMetricCommand, { metricType: 'invalid', value: 5 }))).success, false);
    assert.equal((await engine.execute(makeCommand(LogHealthMetricCommand, { metricType: 'sleep_hours', value: -2 }))).success, false);
    assert.equal((await engine.execute(makeCommand(LogRecoveryCheckCommand, { sleepQuality: 'bad' }))).success, false);

    const baseline = await engine.executeQuery(makeQuery(HealthStatusQuery));
    assert.equal((baseline.output as { status: string }).status, 'baseline');

    const metric = await engine.execute(makeCommand(LogHealthMetricCommand, { metricType: 'movement_minutes', value: 45 }));
    assert.equal(metric.success, true);
    assert.equal(metric.events[0]?.type, HealthEvents.HealthMetricLogged);

    const healthy = await engine.execute(makeCommand(LogRecoveryCheckCommand, {
        sleepQuality: 0.9,
        energyLevel: 0.85,
        stressLoad: 0.15
    }));
    assert.equal(healthy.success, true);
    assert.deepEqual(healthy.events.map(e => e.type), [HealthEvents.RecoveryChecked]);
    assert.ok((healthy.output as { burnoutRisk: number }).burnoutRisk < 0.3);

    const strained = await engine.execute(makeCommand(LogRecoveryCheckCommand, {
        sleepQuality: 0.2,
        energyLevel: 0.15,
        stressLoad: 0.95
    }));
    assert.equal(strained.success, true);
    assert.deepEqual(strained.events.map(e => e.type), [HealthEvents.RecoveryChecked, HealthEvents.RecoveryAlertRaised]);
    assert.ok((strained.output as { burnoutRisk: number }).burnoutRisk >= 0.7);

    const status = await engine.executeQuery(makeQuery(HealthStatusQuery));
    const st = status.output as { status: string; burnoutRisk: number; recoveryCapacity: number; metricCount: number; checkCount: number };
    assert.equal(st.status, 'strained');
    assert.equal(st.metricCount, 1);
    assert.equal(st.checkCount, 2);
});

test('FinanceEngine tracks burn, runway, sovereignty index, and emits RunwayAlertRaised < 3 months', async () => {
    const engine = new FinanceEngine();
    assert.equal(engine.id, 'engine:finance');

    assert.equal((await engine.execute(makeCommand(RecordFinanceEntryCommand, { kind: 'outflow', amount: -50 }))).success, false);
    assert.equal((await engine.execute(makeCommand(RecordFinanceEntryCommand, { kind: 'bad', amount: 100 }))).success, false);
    assert.equal((await engine.execute(makeCommand(SetReserveSnapshotCommand, { liquidReserve: -1 }))).success, false);

    // Healthy reserve with 0 outflows -> runway >= 3, no RunwayAlertRaised
    const resHealthy = await engine.execute(makeCommand(SetReserveSnapshotCommand, { liquidReserve: 24000, currency: 'USD' }));
    assert.equal(resHealthy.success, true);
    assert.deepEqual(resHealthy.events.map(e => e.type), [FinanceEvents.ReserveSnapshotUpdated]);

    await engine.execute(makeCommand(RecordFinanceEntryCommand, { kind: 'inflow', amount: 2000, month: '2026-11', category: 'salary' }));
    // Outflow 6000 -> net burn = 4000 -> runway = 24000 / 4000 = 6 months (>= 3, no alert)
    const out1 = await engine.execute(makeCommand(RecordFinanceEntryCommand, { kind: 'outflow', amount: 6000, month: '2026-11', category: 'ops' }));
    assert.deepEqual(out1.events.map(e => e.type), [FinanceEvents.FinanceEntryRecorded]);

    // Drop reserve to 8000 -> runway = 8000 / 4000 = 2 months (< 3 -> RunwayAlertRaised)
    const resLow = await engine.execute(makeCommand(SetReserveSnapshotCommand, { liquidReserve: 8000 }));
    assert.deepEqual(resLow.events.map(e => e.type), [FinanceEvents.ReserveSnapshotUpdated, FinanceEvents.RunwayAlertRaised]);

    // Additional outflow increases burn -> still < 3 -> RunwayAlertRaised also triggers on RecordFinanceEntry
    const out2 = await engine.execute(makeCommand(RecordFinanceEntryCommand, { kind: 'outflow', amount: 2000, month: '2026-11', category: 'tax' }));
    assert.deepEqual(out2.events.map(e => e.type), [FinanceEvents.FinanceEntryRecorded, FinanceEvents.RunwayAlertRaised]);

    const overview = await engine.executeQuery(makeQuery(FinanceOverviewQuery));
    const ov = overview.output as { monthlyBurn: number; runwayMonths: number; sovereigntyIndex: number; liquidReserve: number };
    assert.equal(ov.liquidReserve, 8000);
    assert.equal(ov.monthlyBurn, 6000);
    assert.equal(ov.runwayMonths, 1.33);
    assert.ok(ov.sovereigntyIndex >= 0 && ov.sovereigntyIndex <= 1);
});

test('RelationshipEngine manages contacts, reciprocity balance, commitments, and overdue cadence', async () => {
    const engine = new RelationshipEngine();
    assert.equal(engine.id, 'engine:relationship');

    assert.equal((await engine.execute(makeCommand(UpsertContactCommand, { name: '' }))).success, false);
    assert.equal((await engine.execute(makeCommand(UpsertContactCommand, { name: 'Ada', cadenceDays: 0 }))).success, false);
    assert.equal((await engine.execute(makeCommand(LogRelationshipTouchCommand, { contactId: 'missing', summary: 'hi' }))).success, false);

    const c1 = await engine.execute(makeCommand(UpsertContactCommand, {
        id: 'contact:ada',
        name: 'Ada Lovelace',
        tier: 'inner_circle',
        cadenceDays: 7
    }));
    assert.equal(c1.success, true);
    assert.equal(c1.events[0]?.type, RelationshipEvents.ContactUpserted);

    const t1 = await engine.execute(makeCommand(LogRelationshipTouchCommand, {
        contactId: 'contact:ada',
        direction: 'given',
        summary: 'Reviewed kernel notes',
        commitment: 'Share architecture draft'
    }));
    assert.equal(t1.success, true);
    assert.equal(t1.events[0]?.type, RelationshipEvents.RelationshipTouchLogged);
    assert.equal((t1.output as { contact: { reciprocityScore: number; openCommitments: string[] } }).contact.reciprocityScore, 0);
    assert.deepEqual((t1.output as { contact: { openCommitments: string[] } }).contact.openCommitments, ['Share architecture draft']);

    const t2 = await engine.execute(makeCommand(LogRelationshipTouchCommand, {
        contactId: 'contact:ada',
        direction: 'received',
        summary: 'Received benchmark feedback',
        fulfilledCommitment: 'Share architecture draft'
    }));
    assert.equal((t2.output as { contact: { reciprocityScore: number; openCommitments: string[] } }).contact.reciprocityScore, 1);
    assert.deepEqual((t2.output as { contact: { openCommitments: string[] } }).contact.openCommitments, []);

    const net = await engine.executeQuery(makeQuery(RelationshipNetworkQuery));
    const nOut = net.output as { totalContacts: number; averageReciprocity: number; overdueContacts: string[] };
    assert.equal(nOut.totalContacts, 1);
    assert.equal(nOut.averageReciprocity, 1);
    assert.equal(nOut.overdueContacts.length, 0);
});

test('IdentityEngine defines core values and deterministically scores action alignment', async () => {
    const engine = new IdentityEngine();
    assert.equal(engine.id, 'engine:identity');

    assert.equal((await engine.execute(makeCommand(DefineCoreValueCommand, { name: 'Autonomy', principle: '' }))).success, false);
    assert.equal((await engine.execute(makeCommand(CheckValueAlignmentCommand, { actionTitle: '' }))).success, false);

    const v1 = await engine.execute(makeCommand(DefineCoreValueCommand, {
        name: 'Local Sovereignty',
        principle: 'Keep all personal cognition local-first without lock-in',
        nonNegotiable: true,
        weight: 0.95,
        alignedKeywords: ['local', 'offline', 'ownership'],
        conflictKeywords: ['cloud-only', 'lock-in', 'telemetry-sell']
    }));
    assert.equal(v1.success, true);
    assert.equal(v1.events[0]?.type, IdentityEvents.CoreValueDefined);

    const aligned = await engine.execute(makeCommand(CheckValueAlignmentCommand, {
        actionTitle: 'Build offline local ownership storage',
        tags: ['local']
    }));
    assert.equal(aligned.success, true);
    assert.equal(aligned.events[0]?.type, IdentityEvents.AlignmentChecked);
    assert.equal((aligned.output as { verdict: string; violatedNonNegotiables: string[] }).verdict, 'aligned');
    assert.deepEqual((aligned.output as { violatedNonNegotiables: string[] }).violatedNonNegotiables, []);

    const violated = await engine.execute(makeCommand(CheckValueAlignmentCommand, {
        actionTitle: 'Force cloud-only lock-in account'
    }));
    assert.equal((violated.output as { verdict: string; violatedNonNegotiables: string[] }).verdict, 'misaligned');
    assert.deepEqual((violated.output as { violatedNonNegotiables: string[] }).violatedNonNegotiables, ['Local Sovereignty']);

    const charter = await engine.executeQuery(makeQuery(IdentityCharterQuery));
    const ch = charter.output as { values: unknown[]; nonNegotiableCount: number; recentChecks: unknown[] };
    assert.equal(ch.values.length, 1);
    assert.equal(ch.nonNegotiableCount, 1);
    assert.equal(ch.recentChecks.length, 2);
});

test('RulesEngine manages operating rules and evaluates caller signals deterministically', async () => {
    const engine = new RulesEngine();
    assert.equal(engine.id, 'engine:rules');

    assert.equal((await engine.execute(makeCommand(UpsertOperatingRuleCommand, {
        name: 'Bad Threshold',
        field: 'runwayMonths',
        operator: 'lt',
        threshold: 'three',
        actionGuidance: 'Cut burn'
    }))).success, false);
    assert.equal((await engine.execute(makeCommand(EvaluateOperatingRulesCommand, { signals: null }))).success, false);

    const r1 = await engine.execute(makeCommand(UpsertOperatingRuleCommand, {
        id: 'rule:runway',
        name: 'Runway Guardrail',
        field: 'finance.runwayMonths',
        operator: 'lt',
        threshold: 3,
        actionGuidance: 'Pause discretionary spend',
        priority: 10
    }));
    assert.equal(r1.success, true);
    assert.equal(r1.events[0]?.type, RulesEvents.OperatingRuleUpserted);

    await engine.execute(makeCommand(UpsertOperatingRuleCommand, {
        id: 'rule:burnout',
        name: 'Burnout Circuit Breaker',
        field: 'burnoutRisk',
        operator: 'gte',
        threshold: 0.7,
        actionGuidance: 'Switch to Recovery mode',
        priority: 5
    }));
    await engine.execute(makeCommand(UpsertOperatingRuleCommand, {
        id: 'rule:disabled',
        name: 'Disabled Rule',
        field: 'burnoutRisk',
        operator: 'gte',
        threshold: 0,
        actionGuidance: 'Should not trigger',
        enabled: false
    }));

    const evalRes = await engine.execute(makeCommand(EvaluateOperatingRulesCommand, {
        signals: { finance: { runwayMonths: 2.1 }, burnoutRisk: 0.75 }
    }));
    assert.equal(evalRes.success, true);
    assert.equal(evalRes.events[0]?.type, RulesEvents.OperatingRulesEvaluated);
    const eOut = evalRes.output as { evaluatedCount: number; matchedCount: number; guidance: string[] };
    assert.equal(eOut.evaluatedCount, 2);
    assert.equal(eOut.matchedCount, 2);
    assert.deepEqual(eOut.guidance, ['Pause discretionary spend', 'Switch to Recovery mode']);

    const list = await engine.executeQuery(makeQuery(ListOperatingRulesQuery, { enabledOnly: true }));
    assert.equal((list.output as { rules: unknown[]; totalRules: number; enabledRules: number }).rules.length, 2);
    assert.equal((list.output as { totalRules: number }).totalRules, 3);
});

test('SimulationEngine runs deterministic counterfactual projections and validates inputs', async () => {
    const engineA = new SimulationEngine();
    const engineB = new SimulationEngine();
    assert.equal(engineA.id, 'engine:simulation');

    assert.equal((await engineA.execute(makeCommand(RunCounterfactualSimulationCommand, { horizonMonths: 0 }))).success, false);
    assert.equal((await engineA.execute(makeCommand(RunCounterfactualSimulationCommand, { reserve: -100 }))).success, false);
    assert.equal((await engineA.execute(makeCommand(RunCounterfactualSimulationCommand, { shockFactor: 1.5 }))).success, false);

    const payload = {
        label: 'Baseline Growth',
        horizonMonths: 6,
        initialAgencyScore: 60,
        monthlyAgencyDelta: 2,
        monthlyBurn: 2000,
        monthlyIncome: 3000,
        reserve: 12000,
        shockFactor: 0.1
    };
    const simA = await engineA.execute(makeCommand(RunCounterfactualSimulationCommand, payload));
    const simB = await engineB.execute(makeCommand(RunCounterfactualSimulationCommand, payload));
    assert.equal(simA.success, true);
    assert.equal(simA.events[0]?.type, SimulationEvents.SimulationCompleted);
    const outA = simA.output as { projectedScore: number; finalReserve: number; resilienceVerdict: string; runwayCurve: unknown[] };
    const outB = simB.output as { projectedScore: number; finalReserve: number; resilienceVerdict: string; runwayCurve: unknown[] };
    assert.equal(outA.resilienceVerdict, 'resilient');
    assert.equal(outA.runwayCurve.length, 6);
    assert.deepEqual(outA.runwayCurve, outB.runwayCurve);

    const fragile = await engineA.execute(makeCommand(RunCounterfactualSimulationCommand, {
        label: 'Severe Shock',
        horizonMonths: 6,
        initialAgencyScore: 55,
        monthlyAgencyDelta: 1,
        monthlyBurn: 4000,
        monthlyIncome: 0,
        reserve: 8000,
        shockFactor: 0.8
    }));
    const fOut = fragile.output as { monthsUntilDepletion: number | null; resilienceVerdict: string };
    assert.equal(fOut.monthsUntilDepletion, 2);
    assert.equal(fOut.resilienceVerdict, 'fragile');

    const listed = await engineA.executeQuery(makeQuery(ListSimulationsQuery));
    assert.equal((listed.output as { totalSimulations: number }).totalSimulations, 2);
});

test('All 8 Phase 3 engines persist across shared IRepository, SQLite StorageService.collection, and AurelianKernel', async () => {
    // 1. Shared InMemoryRepository rehydration
    const sharedTopics = new InMemoryRepository<LearningTopic>();
    const sharedSessions = new InMemoryRepository<PracticeSession>();
    const l1 = new LearningEngine({ topics: sharedTopics, sessions: sharedSessions });
    await l1.execute(makeCommand(AddLearningTopicCommand, { title: 'Category Theory' }));
    const l2 = new LearningEngine({ topics: sharedTopics, sessions: sharedSessions });
    const l2Prog = await l2.executeQuery(makeQuery(LearningProgressQuery));
    assert.equal((l2Prog.output as { totalTopics: number }).totalTopics, 1);

    // 2. SQLite StorageService.collection(...) + AurelianKernel dispatch & event bus
    const storage = new StorageService(':memory:');
    await storage.initialize();

    const makeAll = () => ({
        learning: new LearningEngine({ topics: storage.collection('learning_topics'), sessions: storage.collection('learning_sessions') }),
        evolution: new EvolutionEngine({ experiments: storage.collection('experiments'), habits: storage.collection('habits') }),
        health: new HealthEngine({ metrics: storage.collection('health_metrics'), checks: storage.collection('recovery_checks') }),
        finance: new FinanceEngine({ entries: storage.collection('finance_entries'), reserves: storage.collection('finance_reserves') }),
        relationship: new RelationshipEngine({ contacts: storage.collection('contacts'), touches: storage.collection('relationship_touches') }),
        identity: new IdentityEngine({ values: storage.collection('core_values'), checks: storage.collection('alignment_checks') }),
        rules: new RulesEngine({ rules: storage.collection('operating_rules') }),
        simulation: new SimulationEngine({ simulations: storage.collection('simulations') })
    });

    const kernel = new AurelianKernel();
    const seenEvents: string[] = [];
    for (const evt of [
        LearningEvents.LearningTopicAdded,
        EvolutionEvents.HabitTickRecorded,
        HealthEvents.RecoveryAlertRaised,
        FinanceEvents.RunwayAlertRaised,
        RelationshipEvents.ContactUpserted,
        IdentityEvents.CoreValueDefined,
        RulesEvents.OperatingRuleUpserted,
        SimulationEvents.SimulationCompleted
    ]) {
        kernel.eventBus.subscribe(evt, e => seenEvents.push(e.type));
    }

    const first = makeAll();
    for (const eng of Object.values(first)) kernel.registry.register(eng);
    await kernel.boot();

    try {
        assert.equal(kernel.getMetrics().registeredEngines, 8);

        await kernel.commandBus.dispatch(makeCommand(AddLearningTopicCommand, { title: 'Rust Ownership' }));
        await kernel.commandBus.dispatch(makeCommand(RecordHabitTickCommand, { name: 'Journal', completed: true }));
        await kernel.commandBus.dispatch(makeCommand(LogRecoveryCheckCommand, { sleepQuality: 0.2, energyLevel: 0.2, stressLoad: 0.9 }));
        await kernel.commandBus.dispatch(makeCommand(RecordFinanceEntryCommand, { kind: 'outflow', amount: 5000 }));
        await kernel.commandBus.dispatch(makeCommand(SetReserveSnapshotCommand, { liquidReserve: 5000 }));
        await kernel.commandBus.dispatch(makeCommand(UpsertContactCommand, { name: 'Grace Hopper' }));
        await kernel.commandBus.dispatch(makeCommand(DefineCoreValueCommand, { name: 'Clarity', principle: 'Explicit interfaces' }));
        await kernel.commandBus.dispatch(makeCommand(UpsertOperatingRuleCommand, {
            name: 'Low Runway',
            field: 'runwayMonths',
            operator: 'lt',
            threshold: 3,
            actionGuidance: 'Reduce fixed burn'
        }));
        await kernel.commandBus.dispatch(makeCommand(RunCounterfactualSimulationCommand, {
            label: 'SQLite Sim',
            horizonMonths: 4,
            reserve: 10000,
            monthlyBurn: 2000
        }));

        assert.equal(seenEvents.length, 8);

        // Fresh instances attached to the same SQLite collections prove real persistence
        const rehydrated = makeAll();
        assert.equal(((await rehydrated.learning.executeQuery(makeQuery(LearningProgressQuery))).output as { totalTopics: number }).totalTopics, 1);
        assert.equal(((await rehydrated.evolution.executeQuery(makeQuery(EvolutionSummaryQuery))).output as { habits: unknown[] }).habits.length, 1);
        assert.equal(((await rehydrated.health.executeQuery(makeQuery(HealthStatusQuery))).output as { checkCount: number }).checkCount, 1);
        assert.equal(((await rehydrated.finance.executeQuery(makeQuery(FinanceOverviewQuery))).output as { runwayMonths: number }).runwayMonths, 1);
        assert.equal(((await rehydrated.relationship.executeQuery(makeQuery(RelationshipNetworkQuery))).output as { totalContacts: number }).totalContacts, 1);
        assert.equal(((await rehydrated.identity.executeQuery(makeQuery(IdentityCharterQuery))).output as { values: unknown[] }).values.length, 1);
        assert.equal(((await rehydrated.rules.executeQuery(makeQuery(ListOperatingRulesQuery))).output as { totalRules: number }).totalRules, 1);
        assert.equal(((await rehydrated.simulation.executeQuery(makeQuery(ListSimulationsQuery))).output as { totalSimulations: number }).totalSimulations, 1);
    } finally {
        await kernel.shutdown();
        await storage.dispose();
    }
});

test('ARCH-000 §8 boundary check: zero engine-to-engine imports across src/engines/', () => {
    const enginesRoot = resolve(process.cwd(), 'src/engines');
    const files: string[] = [];
    const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.ts')) files.push(full);
        }
    };
    walk(enginesRoot);
    assert.ok(files.length >= 15, `Expected at least 15 files under src/engines, found ${files.length}`);

    const importPattern = /(?:(?:import|export)\s+(?:type\s+)?[^;'"]*?\s+from\s+|import\s*\()\s*['"]([^'"]+)['"]/g;
    const violations: string[] = [];

    for (const file of files) {
        const src = readFileSync(file, 'utf8');
        const ownerDir = relative(enginesRoot, file).split(/[\\/]/)[0] ?? '';
        for (const match of src.matchAll(importPattern)) {
            const spec = match[1];
            if (!spec || !spec.startsWith('.')) continue;
            const resolved = resolve(dirname(file), spec);
            const relToEngines = relative(enginesRoot, resolved);
            if (relToEngines.startsWith('..')) continue; // outside src/engines/
            const targetTop = relToEngines.split(/[\\/]/)[0] ?? '';
            if (targetTop === 'BaseEngine.ts') continue;
            if (ownerDir === 'BaseEngine.ts' || targetTop !== ownerDir) {
                violations.push(`${relative(process.cwd(), file)} -> ${spec}`);
            }
        }
    }

    assert.deepEqual(violations, [], `Prohibited engine-to-engine imports detected: ${violations.join(', ')}`);
});
