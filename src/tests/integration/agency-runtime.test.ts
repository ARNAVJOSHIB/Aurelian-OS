// src/tests/integration/agency-runtime.test.ts
//
// End-to-end integration tests for:
// - Kernel domain isolation (AGENTS.md boundary guarantee)
// - AurelianRuntime (Kernel + AgencyEngine + InMemoryRepository)
// - AurelianHttpServer (UI -> Interaction -> Kernel -> Engine -> Storage)

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { AurelianRuntime } from '../../interaction/AurelianRuntime.ts';
import { AurelianHttpServer } from '../../interaction/HttpServer.ts';
import { AgencyEvents, CurrentAgencyScoreQuery } from '../../engines/agency/types.ts';
import { KernelEvents } from '../../kernel/interfaces/index.ts';

async function collectTsFiles(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...(await collectTsFiles(full)));
        } else if (entry.name.endsWith('.ts')) {
            files.push(full);
        }
    }
    return files;
}

function stripComments(source: string): string {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
}

test('architectural boundary guarantee', async () => {
    const kernelRoot = resolve('src/kernel');
    const kernelFiles = await collectTsFiles(kernelRoot);
    assert.ok(kernelFiles.length > 0);

    const forbiddenTerms = [
        /\bAgencyEngine\b/,
        /\bInMemoryRepository\b/,
        /\bFinance\b/,
        /\bKnowledge\b/,
        /\bResearch\b/
    ];

    // Explicitly enforce AGENTS.md: nothing in src/kernel imports engines, storage, interaction, or app,
    // and no code in src/kernel references domain subsystems.
    for (const file of kernelFiles) {
        const raw = await readFile(file, 'utf8');
        assert.equal(
            /from\s+['"][^'"]*(?:engines|storage|interaction|app)\//.test(raw),
            false,
            `${file} must not import outside src/kernel`
        );
        const code = stripComments(raw);
        for (const pattern of forbiddenTerms) {
            assert.equal(pattern.test(code), false, `${file} code must not match ${pattern}`);
        }
    }
});

test('agency runtime and http presentation tier', async (t) => {
    await t.test('routes Intent -> Recommendation -> User Action through Kernel and HTTP', async () => {
        const runtime = new AurelianRuntime();
        const observedEvents: string[] = [];
        runtime.kernel.eventBus.subscribe(AgencyEvents.InterventionRecommended, () => {
            observedEvents.push(AgencyEvents.InterventionRecommended);
        });
        runtime.kernel.eventBus.subscribe(AgencyEvents.InterventionAccepted, () => {
            observedEvents.push(AgencyEvents.InterventionAccepted);
        });
        runtime.kernel.eventBus.subscribe(KernelEvents.IntentDispatched, () => {
            observedEvents.push(KernelEvents.IntentDispatched);
        });

        await runtime.boot();
        assert.equal(runtime.kernel.state, 'Ready');
        assert.equal(runtime.kernel.getHealth().status, 'Healthy');

        const server = new AurelianHttpServer({
            runtime,
            webRoot: resolve('src/web'),
            host: '127.0.0.1',
            port: 0
        });
        const addr = await server.start();

        try {
            // 1. Static presentation assets, Steampunk Vitoriano tokens, offline guarantee & /landing
            const htmlRes = await fetch(`${addr.url}/`);
            assert.equal(htmlRes.status, 200);
            const html = await htmlRes.text();
            assert.ok(html.includes('AURELIAN'));
            assert.ok(!html.includes('https://'), 'ADR-002/006: no external runtime CDN links in src/web');

            const tokensCss = await (await fetch(`${addr.url}/css/tokens.css`)).text();
            assert.ok(tokensCss.includes('--brass-steampunk: #B5A642'));
            assert.ok(!tokensCss.includes('https://'));

            const fontsCss = await (await fetch(`${addr.url}/fonts/fonts.css`)).text();
            assert.ok(fontsCss.includes("font-family: 'IM Fell English'"));
            assert.ok(!fontsCss.includes('https://'));

            const landingRes = await fetch(`${addr.url}/landing`);
            assert.equal(landingRes.status, 200);
            const landingHtml = await landingRes.text();
            assert.ok(landingHtml.includes('AURELIAN OS'));
            assert.ok(landingHtml.includes('--brass-steampunk: #B5A642'));

            const traversalRes = await fetch(`${addr.url}/..%2Fpackage.json`);
            assert.ok(traversalRes.status === 403 || traversalRes.status === 404);

            // 2. Baseline snapshot before observations
            const baseSnap = (await (await fetch(`${addr.url}/api/snapshot`)).json()) as {
                agency: {
                    score: { score: number; confidence: number };
                    state: { status: string; observationCount: number };
                };
            };
            assert.equal(baseSnap.agency.score.score, 50);
            assert.equal(baseSnap.agency.state.status, 'baseline');
            assert.equal(baseSnap.agency.state.observationCount, 0);

            // 3. Submit negative observation -> Assessment -> Advisory Recommendation
            const submitRes = await fetch(`${addr.url}/api/intent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'SubmitObservation',
                    payload: {
                        dimension: 'attention',
                        signal: 'negative',
                        intensity: 0.9,
                        summary: 'Excessive context switching across tasks'
                    }
                })
            });
            assert.equal(submitRes.status, 200);
            const submitJson = (await submitRes.json()) as { success: boolean };
            assert.equal(submitJson.success, true);

            const afterObsSnap = (await (await fetch(`${addr.url}/api/snapshot`)).json()) as {
                agency: {
                    score: { score: number };
                    state: { status: string; observationCount: number };
                    interventions: { interventions: Array<{ id: string; status: string }> };
                };
            };
            assert.equal(afterObsSnap.agency.state.observationCount, 1);
            assert.equal(afterObsSnap.agency.state.status, 'constrained');
            assert.ok(afterObsSnap.agency.score.score < 50);
            assert.equal(afterObsSnap.agency.interventions.interventions.length, 1);
            const recId = afterObsSnap.agency.interventions.interventions[0]!.id;

            // 4. User accepts intervention via HTTP intent
            const acceptRes = await fetch(`${addr.url}/api/intent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'EvaluateIntervention',
                    payload: { interventionId: recId, decision: 'accept' }
                })
            });
            assert.equal(acceptRes.status, 200);

            // 5. Query endpoint works read-only
            const qryRes = await fetch(`${addr.url}/api/query`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: CurrentAgencyScoreQuery })
            });
            assert.equal(qryRes.status, 200);
            const qryJson = (await qryRes.json()) as { success: boolean; output: { basis: string } };
            assert.equal(qryJson.success, true);
            assert.equal(qryJson.output.basis, 'derived-observational');

            assert.ok(observedEvents.includes(AgencyEvents.InterventionRecommended));
            assert.ok(observedEvents.includes(AgencyEvents.InterventionAccepted));
            assert.ok(observedEvents.includes(KernelEvents.IntentDispatched));
        } finally {
            await server.stop();
            runtime.disposeListeners();
            await runtime.shutdown();
            assert.equal(runtime.kernel.state, 'Shutdown');
        }
    });

    await t.test('streams real-time domain events over SSE /api/events', async () => {
        const runtime = new AurelianRuntime();
        await runtime.boot();
        const server = new AurelianHttpServer({
            runtime,
            webRoot: resolve('src/web'),
            host: '127.0.0.1',
            port: 0
        });
        const addr = await server.start();
        const controller = new AbortController();

        try {
            const res = await fetch(`${addr.url}/api/events`, { signal: controller.signal });
            assert.equal(res.status, 200);
            assert.ok(res.body !== null);

            const reader = res.body.getReader();
            const decoder = new TextDecoder();

            await runtime.submitObservationIntent({
                dimension: 'execution',
                signal: 'positive',
                intensity: 0.7,
                summary: 'Shipped vertical slice'
            });

            let collected = '';
            const deadline = Date.now() + 2000;
            while (Date.now() < deadline && !collected.includes('AgencyAssessed')) {
                const { value, done } = await reader.read();
                if (done) break;
                collected += decoder.decode(value, { stream: true });
            }

            assert.ok(collected.includes('event: ObservationRegistered'));
            assert.ok(collected.includes('event: AgencyAssessed'));
        } finally {
            controller.abort();
            await server.stop();
            runtime.disposeListeners();
            await runtime.shutdown();
        }
    });
});
