// src/tests/unit/cognitive-engines.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { LocalHeuristicAiProvider } from '../../ai/LocalHeuristicAiProvider.ts';
import { AttentionEngine } from '../../engines/attention/AttentionEngine.ts';
import {
    AttentionMetricsQuery,
    CompleteFocusSessionCommand,
    CurrentFocusStateQuery,
    RecordInterruptionCommand,
    StartFocusSessionCommand
} from '../../engines/attention/types.ts';
import { ContextEngine } from '../../engines/context/ContextEngine.ts';
import {
    CurrentCognitiveContextQuery,
    PushWorkingMemoryCommand,
    SetActiveFocusCommand,
    SetOperatingModeCommand,
    WorkingMemorySnapshotQuery
} from '../../engines/context/types.ts';
import { DecisionEngine } from '../../engines/decision/DecisionEngine.ts';
import {
    CommitDecisionCommand,
    CreateDecisionCommand,
    ListDecisionsQuery,
    ReviewDecisionOutcomeCommand
} from '../../engines/decision/types.ts';
import { KnowledgeEngine } from '../../engines/knowledge/KnowledgeEngine.ts';
import {
    AddKnowledgeItemCommand,
    GetKnowledgeGraphQuery,
    LinkKnowledgeCommand,
    SearchKnowledgeQuery,
    UpdateKnowledgeItemCommand
} from '../../engines/knowledge/types.ts';
import { MissionEngine } from '../../engines/mission/MissionEngine.ts';
import {
    CreateMissionCommand,
    CreateProjectCommand,
    CreateTaskCommand,
    GetMissionHierarchyQuery,
    TransitionMissionLifecycleCommand,
    UpdateTaskStatusCommand
} from '../../engines/mission/types.ts';
import { ReflectionEngine } from '../../engines/reflection/ReflectionEngine.ts';
import {
    PromoteLessonToKnowledgeCommand,
    RecordReflectionCommand,
    ReflectionSummaryQuery
} from '../../engines/reflection/types.ts';
import { makeCommand, makeQuery } from '../../testing/MockEngine.ts';

test('DecisionEngine enforces ADR-003 alternatives and INV-002 rationale', async () => {
    const engine = new DecisionEngine();

    const oneAlt = await engine.execute(
        makeCommand(CreateDecisionCommand, {
            prompt: 'Only one option',
            alternatives: [{ title: 'A' }]
        })
    );
    assert.equal(oneAlt.success, false);

    const created = await engine.execute(
        makeCommand(CreateDecisionCommand, {
            prompt: 'Storage strategy',
            reversibility: 'hard_to_reverse',
            alternatives: [{ id: 'a1', title: 'SQLite' }, { id: 'a2', title: 'Flat JSON' }]
        })
    );
    assert.equal(created.success, true);
    const id = (created.output as { id: string }).id;

    const noRationale = await engine.execute(
        makeCommand(CommitDecisionCommand, { decisionId: id, chosenAlternativeId: 'a1', rationale: '' })
    );
    assert.equal(noRationale.success, false);

    const committed = await engine.execute(
        makeCommand(CommitDecisionCommand, {
            decisionId: id,
            chosenAlternativeId: 'a1',
            rationale: 'WAL transactions and FTS5 fit offline needs'
        })
    );
    assert.equal(committed.success, true);

    const reviewed = await engine.execute(
        makeCommand(ReviewDecisionOutcomeCommand, {
            decisionId: id,
            actualOutcome: 'Zero dependency persistence worked cleanly',
            qualityScore: 0.95
        })
    );
    assert.equal(reviewed.success, true);

    const list = await engine.executeQuery(makeQuery(ListDecisionsQuery));
    assert.equal((list.output as { decisions: unknown[] }).decisions.length, 1);
});

test('AttentionEngine manages focus sessions and interruptions', async () => {
    const engine = new AttentionEngine();

    const started = await engine.execute(
        makeCommand(StartFocusSessionCommand, { label: 'Kernel design', targetMinutes: 50 })
    );
    assert.equal(started.success, true);
    const sessionId = (started.output as { id: string }).id;

    // Prevent concurrent overlapping active sessions
    assert.equal(
        (await engine.execute(makeCommand(StartFocusSessionCommand, { label: 'Second' }))).success,
        false
    );

    await engine.execute(
        makeCommand(RecordInterruptionCommand, { sessionId, source: 'notification', severity: 'low' })
    );
    const focusNow = await engine.executeQuery(makeQuery(CurrentFocusStateQuery));
    assert.equal((focusNow.output as { interruptionCount: number }).interruptionCount, 1);

    await engine.execute(
        makeCommand(CompleteFocusSessionCommand, { sessionId, completedNaturally: true })
    );
    const metrics = await engine.executeQuery(makeQuery(AttentionMetricsQuery));
    assert.equal((metrics.output as { completedSessions: number }).completedSessions, 1);
});

test('ContextEngine manages operating mode, focus, and TTL working memory', async () => {
    const engine = new ContextEngine();

    await engine.execute(makeCommand(SetOperatingModeCommand, { mode: 'Deep Work' }));
    await engine.execute(makeCommand(SetActiveFocusCommand, { focusLabel: 'Architecture' }));
    await engine.execute(makeCommand(PushWorkingMemoryCommand, { key: 'active_rfc', value: 'RFC-009', ttlMs: 60_000 }));

    const ctx = await engine.executeQuery(makeQuery(CurrentCognitiveContextQuery));
    assert.equal((ctx.output as { operatingMode: string }).operatingMode, 'Deep Work');
    const wm = await engine.executeQuery(makeQuery(WorkingMemorySnapshotQuery));
    assert.equal((wm.output as { entries: unknown[] }).entries.length, 1);
});

test('MissionEngine computes hierarchical progress and validates MSS §20 transitions', async () => {
    const engine = new MissionEngine();

    const m = await engine.execute(
        makeCommand(CreateMissionCommand, { title: 'Cognitive OS', purpose: 'Increase human agency' })
    );
    const missionId = (m.output as { id: string }).id;

    const p = await engine.execute(
        makeCommand(CreateProjectCommand, { missionId, title: 'Data Layer' })
    );
    const projectId = (p.output as { id: string }).id;

    const t1 = await engine.execute(makeCommand(CreateTaskCommand, { projectId, title: 'Migrations' }));
    await engine.execute(makeCommand(CreateTaskCommand, { projectId, title: 'Backups' }));
    const task1Id = (t1.output as { id: string }).id;

    await engine.execute(makeCommand(UpdateTaskStatusCommand, { taskId: task1Id, status: 'completed' }));
    const hierarchy = await engine.executeQuery(makeQuery(GetMissionHierarchyQuery, { missionId }));
    const progress = (hierarchy.output as { hierarchy: Array<{ mission: { progress: number } }> }).hierarchy[0]?.mission.progress;
    assert.equal(progress, 50);

    const badTransition = await engine.execute(
        makeCommand(TransitionMissionLifecycleCommand, { missionId, lifecycleStatus: 'Draft' })
    );
    assert.equal(badTransition.success, false, 'Active -> Draft is not permitted in MSS §20');
});

test('ReflectionEngine and KnowledgeEngine graph + BM25 search + LocalHeuristicAiProvider', async () => {
    const reflection = new ReflectionEngine();
    const rec = await reflection.execute(
        makeCommand(RecordReflectionCommand, {
            period: 'session',
            subjectTitle: 'SQLite Migration',
            expectedOutcome: 'Clean boot',
            actualOutcome: 'FTS5 integrated',
            lessons: ['Always enforce defensive cloning on repositories']
        })
    );
    const reflectionId = (rec.output as { id: string }).id;

    const promo = await reflection.execute(
        makeCommand(PromoteLessonToKnowledgeCommand, { reflectionId, lessonIndex: 0 })
    );
    assert.equal(promo.success, true);
    assert.equal(promo.events[0]?.type, 'LessonPromotionRequested');
    const summary = await reflection.executeQuery(makeQuery(ReflectionSummaryQuery));
    assert.equal((summary.output as { promotedLessons: number }).promotedLessons, 1);

    const knowledge = new KnowledgeEngine();
    const k1 = await knowledge.execute(
        makeCommand(AddKnowledgeItemCommand, {
            title: 'Repository Isolation',
            kind: 'principle',
            content: 'Defensive cloning prevents shared-memory aliasing bugs',
            tags: ['storage', 'architecture']
        })
    );
    const k2 = await knowledge.execute(
        makeCommand(AddKnowledgeItemCommand, {
            title: 'Local First Storage',
            kind: 'heuristic',
            content: 'Use node:sqlite WAL mode for resilient local ownership',
            tags: ['sqlite']
        })
    );
    const id1 = (k1.output as { id: string }).id;
    const id2 = (k2.output as { id: string }).id;

    await knowledge.execute(makeCommand(UpdateKnowledgeItemCommand, { id: id1, confidence: 0.95 }));
    assert.equal((await knowledge.execute(makeCommand(LinkKnowledgeCommand, { fromId: id1, toId: id1, relation: 'supports' }))).success, false);

    const linked = await knowledge.execute(
        makeCommand(LinkKnowledgeCommand, { fromId: id1, toId: id2, relation: 'supports' })
    );
    assert.equal(linked.success, true);

    const search = await knowledge.executeQuery(makeQuery(SearchKnowledgeQuery, { query: 'aliasing cloning' }));
    assert.equal((search.output as { items: Array<{ id: string }> }).items[0]?.id, id1);

    const graph = await knowledge.executeQuery(makeQuery(GetKnowledgeGraphQuery, { rootId: id1, depth: 1 }));
    assert.equal((graph.output as { nodes: unknown[]; edges: unknown[] }).nodes.length, 2);
    assert.equal((graph.output as { edges: unknown[] }).edges.length, 1);

    const ai = new LocalHeuristicAiProvider();
    const completion = await ai.complete({
        purpose: 'summarize',
        messages: [{ role: 'context', content: 'Focus protects attention. Local storage preserves agency.' }]
    });
    assert.equal(completion.advisory, true);
    const emb = await ai.embed('human agency cognitive operating system');
    assert.equal(emb.dimensions, 32);
    assert.ok(emb.vector.some(v => v > 0));
});
