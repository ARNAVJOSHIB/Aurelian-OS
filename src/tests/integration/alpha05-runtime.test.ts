// src/tests/integration/alpha05-runtime.test.ts
//
// Full Alpha 0.5 vertical slice integration test:
// - SQLite persistence across restart
// - ServiceRegistry (StorageService, AiService) + 7 Core Engines
// - Cross-engine Kernel workflows (Mission -> Agency, Attention -> Agency,
//   Reflection -> Knowledge FTS5, Context -> AttentionScheduler)
// - Encrypted AES-256-GCM Backup & Restore + AI synthesis via HTTP

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { AurelianRuntime } from '../../interaction/AurelianRuntime.ts';
import { AurelianHttpServer } from '../../interaction/HttpServer.ts';
import {
    CurrentAgencyStateQuery
} from '../../engines/agency/types.ts';
import {
    CompleteFocusSessionCommand,
    StartFocusSessionCommand
} from '../../engines/attention/types.ts';
import { SetOperatingModeCommand } from '../../engines/context/types.ts';
import { SearchKnowledgeQuery } from '../../engines/knowledge/types.ts';
import {
    CreateMissionCommand,
    CreateProjectCommand,
    CreateTaskCommand,
    UpdateTaskStatusCommand
} from '../../engines/mission/types.ts';
import {
    PromoteLessonToKnowledgeCommand,
    RecordReflectionCommand
} from '../../engines/reflection/types.ts';

test('alpha 0.5 sqlite runtime and cross-engine workflows', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aurelian-alpha05-'));
    const dbPath = join(dir, 'aurelian.db');

    const runtime = new AurelianRuntime({ dbPath });
    await runtime.boot();

    try {
        assert.equal(runtime.kernel.state, 'Ready');
        assert.equal(runtime.kernel.getMetrics().registeredServices, 7);
        assert.equal(runtime.kernel.getMetrics().registeredEngines, 15);

        // 1. Context Operating Mode -> Kernel AttentionScheduler policy
        await runtime.dispatchIntent(SetOperatingModeCommand, { mode: 'Deep Work' });
        assert.equal(runtime.kernel.getAttentionPolicy().deferBackground, true);

        // 2. Mission -> Task Completion -> Execution observation on AgencyEngine
        const mRes = await runtime.dispatchIntent(CreateMissionCommand, {
            title: 'Alpha 0.5',
            purpose: 'Validate multi-engine cognition'
        });
        const missionId = (mRes.output as { id: string }).id;
        const pRes = await runtime.dispatchIntent(CreateProjectCommand, { missionId, title: 'Core' });
        const projectId = (pRes.output as { id: string }).id;
        const tRes = await runtime.dispatchIntent(CreateTaskCommand, { projectId, title: 'Wire SQLite' });
        const taskId = (tRes.output as { id: string }).id;

        await runtime.dispatchIntent(UpdateTaskStatusCommand, { taskId, status: 'completed' });

        // 3. Attention Focus Session -> Attention observation on AgencyEngine
        const fRes = await runtime.dispatchIntent(StartFocusSessionCommand, {
            label: 'Verification block',
            targetMinutes: 30
        });
        const sessionId = (fRes.output as { id: string }).id;
        await runtime.dispatchIntent(CompleteFocusSessionCommand, { sessionId, completedNaturally: true });

        const agencyState = (await runtime.query(CurrentAgencyStateQuery)).output as {
            observationCount: number;
            dimensions: { execution: number; attention: number };
        };
        assert.equal(agencyState.observationCount, 2);
        assert.ok(agencyState.dimensions.execution > 0.5);
        assert.ok(agencyState.dimensions.attention > 0.5);

        // 4. Reflection -> Promote Lesson -> KnowledgeEngine indexed in SQLite FTS5
        const refRes = await runtime.dispatchIntent(RecordReflectionCommand, {
            period: 'session',
            subjectTitle: 'Cross Engine Wiring',
            expectedOutcome: 'Clean separation',
            actualOutcome: 'All workflows ran through Kernel bus',
            lessons: ['Cross-engine reactions belong in the Interaction layer, never inside engines']
        });
        const reflectionId = (refRes.output as { id: string }).id;
        await runtime.dispatchIntent(PromoteLessonToKnowledgeCommand, { reflectionId, lessonIndex: 0 });

        const knwSearch = await runtime.query(SearchKnowledgeQuery, { query: 'Interaction layer' });
        const searchOut = knwSearch.output as { items: Array<{ title: string }>; backend: string };
        assert.equal(searchOut.backend, 'sqlite-fts5');
        assert.equal(searchOut.items.length, 1);

        // 5. HTTP Server: Backup/Restore, AI synthesis, Snapshot
        const server = new AurelianHttpServer({
            runtime,
            webRoot: resolve('src/web'),
            host: '127.0.0.1',
            port: 0
        });
        const addr = await server.start();
        try {
            const snap = (await (await fetch(`${addr.url}/api/snapshot`)).json()) as {
                storageMode: string;
                knowledge: { searchBackend: string };
            };
            assert.equal(snap.storageMode, 'sqlite');
            assert.equal(snap.knowledge.searchBackend, 'sqlite-fts5');

            const aiOut = (await (
                await fetch(`${addr.url}/api/ai/synthesize`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ purpose: 'review', text: 'Mission progressed cleanly. Focus maintained.' })
                })
            ).json()) as { advisory: boolean; output: string };
            assert.equal(aiOut.advisory, true);
            assert.ok(aiOut.output.includes('Advisory Local Synthesis'));

            const backupOut = (await (
                await fetch(`${addr.url}/api/backup`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ passphrase: 'test-vault-passphrase' })
                })
            ).json()) as { encrypted: boolean; backup: unknown };
            assert.equal(backupOut.encrypted, true);

            const restoreRes = await fetch(`${addr.url}/api/restore`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ backup: backupOut.backup, passphrase: 'test-vault-passphrase' })
            });
            assert.equal(restoreRes.status, 200);
        } finally {
            await server.stop();
        }
    } finally {
        runtime.disposeListeners();
        await runtime.shutdown();
    }

    // 6. Restart against the same SQLite DB file and confirm state persisted!
    const reopened = new AurelianRuntime({ dbPath });
    await reopened.boot();
    try {
        const persistedAgency = (await reopened.query(CurrentAgencyStateQuery)).output as {
            observationCount: number;
        };
        assert.equal(persistedAgency.observationCount, 2);

        const persistedKnw = (await reopened.query(SearchKnowledgeQuery, { query: 'Interaction' })).output as {
            items: unknown[];
        };
        assert.equal(persistedKnw.items.length, 1);
    } finally {
        reopened.disposeListeners();
        await reopened.shutdown();
        rmSync(dir, { recursive: true, force: true });
    }
});
