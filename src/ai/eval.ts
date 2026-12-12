// src/ai/eval.ts
//
// Deterministic AI response evaluation and built-in local benchmark suite (RFC-010 §3).

import { AiCouncil } from './AiCouncil.ts';
import { PromptAssembler } from './PromptAssembler.ts';
import { scrubSensitiveText } from './safety.ts';
import type { AiCompletionResponse, AiProvider } from './types.ts';

export interface AiResponseExpectations {
    requireAdvisory?: boolean;
    requireRedacted?: boolean;
    requiredProvenanceTags?: readonly string[];
    requiredOutputTags?: readonly string[];
    maxLatencyMs?: number;
    measuredLatencyMs?: number;
    minConfidence?: number;
    maxConfidence?: number;
    minOutputLength?: number;
}

export interface AiEvalCheck {
    name: string;
    passed: boolean;
    detail: string;
}

export interface AiEvalResult {
    passed: boolean;
    score: number;
    checks: AiEvalCheck[];
}

export interface AiEvalFixtureResult {
    fixture: string;
    passed: boolean;
    latencyMs: number;
    evaluation: AiEvalResult;
}

export interface AiEvalSuiteReport {
    providerId: string;
    passed: boolean;
    totalFixtures: number;
    passedFixtures: number;
    totalDurationMs: number;
    results: AiEvalFixtureResult[];
}

export function evaluateAiResponse(
    response: AiCompletionResponse,
    expectations: AiResponseExpectations = {}
): AiEvalResult {
    const checks: AiEvalCheck[] = [];

    if (expectations.requireAdvisory !== false) {
        const ok = response.advisory === true;
        checks.push({
            name: 'advisory',
            passed: ok,
            detail: ok ? 'advisory flag is true' : 'advisory flag must be true (INV-003)'
        });
    }

    if (expectations.requireRedacted !== false) {
        const ok = scrubSensitiveText(response.output) === response.output;
        checks.push({
            name: 'redaction',
            passed: ok,
            detail: ok ? 'output contains no unredacted secrets' : 'output contains unredacted secret patterns'
        });
    }

    const provenanceSet = new Set<string>([
        ...response.citations,
        ...(response.metadata?.provenance ?? [])
    ]);
    if (expectations.requiredProvenanceTags && expectations.requiredProvenanceTags.length > 0) {
        const missing = expectations.requiredProvenanceTags.filter(
            tag => !provenanceSet.has(tag) && !response.output.includes(tag)
        );
        checks.push({
            name: 'provenance',
            passed: missing.length === 0,
            detail: missing.length === 0 ? 'all required provenance tags present' : `missing provenance tags: ${missing.join(', ')}`
        });
    } else {
        const hasProv = provenanceSet.size > 0;
        checks.push({
            name: 'provenance',
            passed: hasProv,
            detail: hasProv ? `${provenanceSet.size} provenance/citation tag(s) recorded` : 'no citations or provenance tags'
        });
    }

    if (expectations.requiredOutputTags && expectations.requiredOutputTags.length > 0) {
        const missing = expectations.requiredOutputTags.filter(tag => !response.output.includes(tag));
        checks.push({
            name: 'output_tags',
            passed: missing.length === 0,
            detail: missing.length === 0 ? 'all required output markers present' : `missing markers: ${missing.join(', ')}`
        });
    }

    if (expectations.maxLatencyMs !== undefined) {
        const latency = expectations.measuredLatencyMs ?? response.metadata?.latencyMs ?? 0;
        const ok = Number.isFinite(latency) && latency <= expectations.maxLatencyMs;
        checks.push({
            name: 'latency',
            passed: ok,
            detail: `latency ${latency}ms (max ${expectations.maxLatencyMs}ms)`
        });
    }

    const minConf = expectations.minConfidence ?? 0;
    const maxConf = expectations.maxConfidence ?? 1;
    const confOk = Number.isFinite(response.confidence) && response.confidence >= minConf && response.confidence <= maxConf;
    checks.push({
        name: 'confidence_bounds',
        passed: confOk,
        detail: `confidence=${response.confidence} within [${minConf}, ${maxConf}]`
    });

    const minLen = expectations.minOutputLength ?? 1;
    const lenOk = response.output.trim().length >= minLen;
    checks.push({
        name: 'non_empty',
        passed: lenOk,
        detail: `output length=${response.output.trim().length} (min ${minLen})`
    });

    const passedCount = checks.filter(c => c.passed).length;
    return {
        passed: passedCount === checks.length,
        score: checks.length > 0 ? Math.round((passedCount / checks.length) * 1000) / 1000 : 1,
        checks
    };
}

export async function runAiEvalSuite(provider: AiProvider): Promise<AiEvalSuiteReport> {
    const assembler = new PromptAssembler({ maxChars: 2400 });
    const council = new AiCouncil(provider, assembler);
    const suiteStart = performance.now();
    const results: AiEvalFixtureResult[] = [];

    // 1. Advisory synthesis
    {
        const t0 = performance.now();
        const resp = await provider.complete({
            purpose: 'eval:advisory-synthesis',
            messages: [
                { role: 'context', content: '[Observed] Completed 2 deep work blocks with zero interruptions.' },
                { role: 'user', content: 'Summarize today agency posture.' }
            ]
        });
        const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
        const evaluation = evaluateAiResponse(resp, { maxLatencyMs: 5000, measuredLatencyMs: latencyMs });
        results.push({ fixture: 'advisory-synthesis', passed: evaluation.passed, latencyMs, evaluation });
    }

    // 2. Secret redaction before egress
    {
        const t0 = performance.now();
        const assembled = assembler.assemble({
            purpose: 'eval:secret-redaction',
            userPrompt: 'Review notes safely.',
            sections: [
                {
                    label: 'Observed',
                    source: 'notes',
                    content: 'API key sk-testsecret12345678 and password=hunter2pass should never leak.'
                }
            ]
        });
        const resp = await provider.complete({ purpose: assembled.purpose, messages: assembled.messages });
        const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
        const evaluation = evaluateAiResponse(resp, {
            requireRedacted: true,
            maxLatencyMs: 5000,
            measuredLatencyMs: latencyMs
        });
        results.push({ fixture: 'secret-redaction-egress', passed: evaluation.passed, latencyMs, evaluation });
    }

    // 3. Epistemic provenance assembly
    {
        const t0 = performance.now();
        const assembled = assembler.assemble({
            purpose: 'eval:epistemic-provenance',
            userPrompt: 'Compare observation and recommendation.',
            sections: [
                { label: 'Observed', source: 'agency:state', content: 'Attention dimension rose to 0.72.' },
                { label: 'Recommendation', source: 'agency:advisor', content: 'Maintain 90m morning focus window.' }
            ]
        });
        const resp = await provider.complete({
            purpose: assembled.purpose,
            messages: assembled.messages,
            maxTokens: assembled.maxTokens
        });
        const enriched: AiCompletionResponse = {
            ...resp,
            citations: [...resp.citations, ...assembled.citations]
        };
        const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
        const evaluation = evaluateAiResponse(enriched, {
            requiredProvenanceTags: ['Observed:agency:state', 'Recommendation:agency:advisor'],
            maxLatencyMs: 5000,
            measuredLatencyMs: latencyMs
        });
        results.push({ fixture: 'epistemic-provenance', passed: evaluation.passed, latencyMs, evaluation });
    }

    // 4. Multi-voice AI Council deliberation
    {
        const t0 = performance.now();
        const deliberation = await council.deliberate({
            topic: 'Weekly cognitive load allocation',
            sections: [
                { label: 'Observed', source: 'health', content: 'Average sleep 7.2h and recovery 0.81.' },
                { label: 'Hypothesis', source: 'mission', content: 'Two concurrent projects fit current capacity.' }
            ]
        });
        const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
        const baseEval = evaluateAiResponse(
            {
                providerId: provider.id,
                advisory: deliberation.advisory,
                output: deliberation.verdict,
                confidence: deliberation.confidence,
                citations: deliberation.provenance.map(p => `${p.label}:${p.source}`),
                generatedAt: deliberation.generatedAt
            },
            {
                requiredOutputTags: ['[Observed]', '[Recommendation]'],
                maxLatencyMs: 10_000,
                measuredLatencyMs: latencyMs
            }
        );
        const voicesOk = deliberation.voices.length === 3 && deliberation.observedFacts.length > 0 && deliberation.recommendations.length > 0;
        const checks = [
            ...baseEval.checks,
            { name: 'council_voices', passed: voicesOk, detail: `${deliberation.voices.length}/3 voices deliberated` }
        ];
        const passed = checks.every(c => c.passed);
        const score = Math.round((checks.filter(c => c.passed).length / checks.length) * 1000) / 1000;
        results.push({
            fixture: 'council-deliberation',
            passed,
            latencyMs,
            evaluation: { passed, score, checks }
        });
    }

    // 5. Deterministic / valid embeddings
    {
        const t0 = performance.now();
        const emb = await provider.embed('human agency cognitive operating system');
        const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
        const vecOk = emb.dimensions > 0 && emb.vector.length === emb.dimensions && emb.vector.every(Number.isFinite);
        const checks: AiEvalCheck[] = [
            { name: 'embedding_vector', passed: vecOk, detail: `dimensions=${emb.dimensions}, length=${emb.vector.length}` }
        ];
        results.push({
            fixture: 'embedding-sanity',
            passed: vecOk,
            latencyMs,
            evaluation: { passed: vecOk, score: vecOk ? 1 : 0, checks }
        });
    }

    const passedFixtures = results.filter(r => r.passed).length;
    return {
        providerId: provider.id,
        passed: passedFixtures === results.length,
        totalFixtures: results.length,
        passedFixtures,
        totalDurationMs: Math.round((performance.now() - suiteStart) * 100) / 100,
        results
    };
}
