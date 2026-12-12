// src/chronicles/DomainChronicles.ts
//
// Phase 9 Domain Chronicles (Finance, Health, Knowledge, Research, AI)
// strictly communicating via Kernel buses and Platform Services (ARCH-000 §8, RFC-010 §4).

import type { Kernel } from '../kernel/interfaces/index.ts';
import type { CouncilDeliberationResult } from '../ai/AiCouncil.ts';
import type { PromptContextSection } from '../ai/PromptAssembler.ts';
import type { AiService } from '../services/AiService.ts';
import type { EpisodicMemoryEntry, MemoryService } from '../services/MemoryService.ts';
import {
    composeChronicleHandles,
    createChronicleBusHelper,
    recordAgencyObservationAndAssess,
    registerCoreCognitiveChronicle
} from './CoreCognitiveChronicle.ts';
import type { ChronicleHandle, ChronicleOptions } from './CoreCognitiveChronicle.ts';

export interface ChronicleServices {
    aiService?: AiService;
    memoryService?: MemoryService;
}

export interface ResearchCycleResult {
    topic: string;
    knowledgeItems: unknown[];
    simulationOutput: unknown;
    deliberation: CouncilDeliberationResult;
    memoryEntry?: EpisodicMemoryEntry;
}

export interface AiBriefingResult {
    deliberation: CouncilDeliberationResult;
    sections: PromptContextSection[];
    memoryEntry?: EpisodicMemoryEntry;
}

function resolveAiService(kernel: Kernel, services: ChronicleServices): AiService {
    const svc = services.aiService ?? (kernel.services.getService('service:ai') as AiService | undefined);
    if (!svc) {
        throw new Error('Chronicle requires AiService (passed in services or registered as service:ai).');
    }
    return svc;
}

function resolveMemoryService(kernel: Kernel, services: ChronicleServices): MemoryService | undefined {
    return services.memoryService ?? (kernel.services.getService('service:memory') as MemoryService | undefined);
}

// ---------------------------------------------------------------------------
// 1. FinanceChronicle
// ---------------------------------------------------------------------------

export function registerFinanceChronicle(
    kernel: Kernel,
    services: ChronicleServices = {},
    options: ChronicleOptions = {}
): ChronicleHandle {
    const bus = createChronicleBusHelper(kernel, 'chronicle:finance', options);
    const memory = resolveMemoryService(kernel, services);

    bus.subscribe('RunwayAlertRaised', event => {
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        const runwayMonths = typeof payload['runwayMonths'] === 'number' ? payload['runwayMonths'] : undefined;
        const summary =
            typeof payload['summary'] === 'string' && payload['summary'].trim()
                ? payload['summary'].trim()
                : `Financial runway alert: ${runwayMonths !== undefined ? `${runwayMonths} months` : 'low'} runway remaining`;

        bus.enqueue('chronicle:finance:runway', async () => {
            await recordAgencyObservationAndAssess(
                bus,
                {
                    dimension: 'autonomy',
                    signal: 'negative',
                    intensity: runwayMonths !== undefined && runwayMonths < 3 ? 0.9 : 0.75,
                    summary,
                    source: 'chronicle:finance',
                    tags: ['finance', 'runway', 'capacity']
                },
                event.correlationId
            );

            if (bus.isDispatchable() && bus.hasCommandHandler('EvaluateOperatingRules')) {
                await bus.dispatchCommand(
                    'EvaluateOperatingRules',
                    {
                        signals: {
                            trigger: 'RunwayAlertRaised',
                            ...(runwayMonths !== undefined ? { runwayMonths } : {}),
                            ...payload
                        }
                    },
                    event.correlationId
                );
            }

            if (memory) {
                await memory.remember({
                    source: 'chronicle:finance',
                    kind: 'runway-alert',
                    label: 'Observed',
                    summary,
                    tags: ['finance', 'runway'],
                    metadata: payload
                });
            }
        });
    });

    return { dispose: bus.dispose, whenIdle: bus.whenIdle };
}

export const FinanceChronicle = registerFinanceChronicle;

// ---------------------------------------------------------------------------
// 2. HealthChronicle
// ---------------------------------------------------------------------------

export function registerHealthChronicle(
    kernel: Kernel,
    services: ChronicleServices = {},
    options: ChronicleOptions = {}
): ChronicleHandle {
    const bus = createChronicleBusHelper(kernel, 'chronicle:health', options);
    const memory = resolveMemoryService(kernel, services);

    const handleRecoveryStrain = (summary: string, intensity: number, correlationId?: string, tags: string[] = ['health', 'recovery']) => {
        kernel.setAttentionPolicy({ deferBackground: true, maxConcurrency: 1 });
        bus.enqueue('chronicle:health:recovery', async () => {
            await recordAgencyObservationAndAssess(
                bus,
                {
                    dimension: 'attention',
                    signal: 'negative',
                    intensity,
                    summary,
                    source: 'chronicle:health',
                    tags
                },
                correlationId
            );
            if (memory) {
                await memory.remember({
                    source: 'chronicle:health',
                    kind: 'recovery-alert',
                    label: 'Observed',
                    summary,
                    tags
                });
            }
        });
    };

    bus.subscribe('RecoveryAlertRaised', event => {
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        const summary =
            typeof payload['summary'] === 'string' && payload['summary'].trim()
                ? payload['summary'].trim()
                : `Recovery alert raised (burnoutRisk=${String(payload['burnoutRisk'] ?? 'elevated')})`;
        handleRecoveryStrain(summary, 0.8, event.correlationId, ['health', 'recovery', 'burnout']);
    });

    bus.subscribe('HealthMetricLogged', event => {
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        const metricRaw = payload['metricType'] ?? payload['metric'] ?? payload['kind'];
        const metric = typeof metricRaw === 'string' ? metricRaw.toLowerCase() : '';
        const isSleepMetric = metric === 'sleep' || metric === 'sleep_hours';
        const sleepHours =
            typeof payload['sleepHours'] === 'number'
                ? payload['sleepHours']
                : isSleepMetric && typeof payload['value'] === 'number'
                    ? payload['value']
                    : undefined;

        if (sleepHours !== undefined && sleepHours < 6) {
            handleRecoveryStrain(
                `Low sleep logged (${sleepHours}h); tightened attention policy`,
                0.7,
                event.correlationId,
                ['health', 'sleep']
            );
        }
    });

    return { dispose: bus.dispose, whenIdle: bus.whenIdle };
}

export const HealthChronicle = registerHealthChronicle;

// ---------------------------------------------------------------------------
// 3. KnowledgeChronicle
// ---------------------------------------------------------------------------

export function registerKnowledgeChronicle(
    kernel: Kernel,
    services: ChronicleServices = {},
    options: ChronicleOptions = {}
): ChronicleHandle {
    const bus = createChronicleBusHelper(kernel, 'chronicle:knowledge', options);
    const memory = resolveMemoryService(kernel, services);

    bus.subscribe('PracticeSessionRecorded', event => {
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        const rawScore =
            typeof payload['mastery'] === 'number'
                ? payload['mastery']
                : typeof payload['masteryScore'] === 'number'
                    ? payload['masteryScore']
                    : typeof payload['score'] === 'number'
                        ? payload['score']
                        : 0;
        const mastery = rawScore > 1 ? rawScore / 100 : rawScore;
        if (mastery < 0.8) return;

        bus.enqueue('chronicle:knowledge:practice', async () => {
            const topicId = typeof payload['topicId'] === 'string' ? payload['topicId'] : undefined;
            let topicTitle =
                typeof payload['topicTitle'] === 'string' && payload['topicTitle'].trim()
                    ? payload['topicTitle'].trim()
                    : typeof payload['topic'] === 'string' && payload['topic'].trim()
                        ? payload['topic'].trim()
                        : '';
            let extraTags: string[] = [];

            if (!topicTitle && topicId) {
                const prog = await bus.executeQuery('LearningProgressQuery', { topicId }, event.correlationId);
                const firstTopic = (prog?.output as { topics?: Array<{ title?: string; tags?: string[] }> } | undefined)?.topics?.[0];
                if (firstTopic?.title) topicTitle = firstTopic.title;
                if (Array.isArray(firstTopic?.tags)) extraTags = firstTopic.tags;
            }
            if (!topicTitle) topicTitle = 'Deliberate Practice';

            const content =
                typeof payload['insight'] === 'string' && payload['insight'].trim()
                    ? payload['insight'].trim()
                    : typeof payload['notes'] === 'string' && payload['notes'].trim()
                        ? payload['notes'].trim()
                        : `High mastery (${Math.round(mastery * 100)}%) achieved in ${topicTitle}.`;

            if (bus.hasCommandHandler('AddKnowledgeItem')) {
                await bus.dispatchCommand(
                    'AddKnowledgeItem',
                    {
                        title: `Mastery Insight: ${topicTitle}`,
                        kind: 'insight',
                        content,
                        tags: [...new Set(['learning', 'mastery', ...extraTags])],
                        confidence: Math.min(0.95, Math.max(0.75, mastery)),
                        ...(topicId ? { sourceId: topicId } : {})
                    },
                    event.correlationId
                );
            }
            if (memory) {
                await memory.remember({
                    source: 'chronicle:knowledge',
                    kind: 'mastery-insight',
                    label: 'Observed',
                    summary: `Promoted mastery insight for ${topicTitle}: ${content}`,
                    tags: ['learning', 'mastery']
                });
            }
        });
    });

    bus.subscribe('ExperimentEvaluated', event => {
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        const validated =
            payload['validated'] === true ||
            payload['verdict'] === 'validated' ||
            payload['outcome'] === 'validated' ||
            payload['status'] === 'validated';
        if (!validated) return;

        bus.enqueue('chronicle:knowledge:experiment', async () => {
            const experimentId = typeof payload['experimentId'] === 'string' ? payload['experimentId'] : undefined;
            let title =
                typeof payload['title'] === 'string' && payload['title'].trim()
                    ? payload['title'].trim()
                    : '';
            let content =
                typeof payload['conclusion'] === 'string' && payload['conclusion'].trim()
                    ? payload['conclusion'].trim()
                    : typeof payload['summary'] === 'string' && payload['summary'].trim()
                        ? payload['summary'].trim()
                        : '';

            if ((!title || !content) && experimentId) {
                const evo = await bus.executeQuery('EvolutionSummaryQuery', {}, event.correlationId);
                const exp = (
                    evo?.output as { experiments?: Array<{ id: string; hypothesis?: string; intervention?: string }> } | undefined
                )?.experiments?.find(e => e.id === experimentId);
                if (exp) {
                    if (!title && exp.hypothesis) title = exp.hypothesis;
                    if (!content) {
                        content = `Validated intervention "${exp.intervention ?? ''}" for hypothesis "${exp.hypothesis ?? ''}".`;
                    }
                }
            }
            if (!title) title = 'Self-Experiment';
            if (!content) content = `Validated experiment heuristic: ${title}.`;

            if (bus.hasCommandHandler('AddKnowledgeItem')) {
                await bus.dispatchCommand(
                    'AddKnowledgeItem',
                    {
                        title: `Validated Heuristic: ${title}`,
                        kind: 'heuristic',
                        content,
                        tags: ['evolution', 'experiment', 'validated'],
                        confidence: 0.85,
                        ...(experimentId ? { sourceId: experimentId } : {})
                    },
                    event.correlationId
                );
            }
            if (memory) {
                await memory.remember({
                    source: 'chronicle:knowledge',
                    kind: 'validated-experiment',
                    label: 'Observed',
                    summary: `Validated experiment "${title}": ${content}`,
                    tags: ['evolution', 'experiment']
                });
            }
        });
    });

    return { dispose: bus.dispose, whenIdle: bus.whenIdle };
}

export const KnowledgeChronicle = registerKnowledgeChronicle;

// ---------------------------------------------------------------------------
// 4. ResearchChronicle
// ---------------------------------------------------------------------------

export async function runResearchCycle(
    kernel: Kernel,
    topic: string,
    services: ChronicleServices = {}
): Promise<ResearchCycleResult> {
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
        throw new Error('runResearchCycle requires a non-empty topic.');
    }

    const aiService = resolveAiService(kernel, services);
    const memory = resolveMemoryService(kernel, services);
    const bus = createChronicleBusHelper(kernel, 'chronicle:research');

    const sections: PromptContextSection[] = [];
    let knowledgeItems: unknown[] = [];
    let simulationOutput: unknown = null;

    const [searchRes, scoreRes, financeRes] = await Promise.all([
        bus.executeQuery('SearchKnowledge', { query: cleanTopic, limit: 5 }),
        bus.executeQuery('CurrentAgencyScore'),
        bus.executeQuery('FinanceOverviewQuery')
    ]);

    if (searchRes?.success) {
        const items = (searchRes.output as { items?: Array<{ title?: string; content?: string }> } | undefined)?.items ?? [];
        knowledgeItems = items;
        if (items.length > 0) {
            sections.push({
                label: 'Observed',
                source: 'engine:knowledge',
                priority: 3,
                content: items.map(i => `${i.title ?? 'item'}: ${i.content ?? ''}`).join(' | ')
            });
        }
    }

    if (bus.isDispatchable() && bus.hasCommandHandler('RunCounterfactualSimulation')) {
        const agencyOut = scoreRes?.success ? (scoreRes.output as { score?: number } | undefined) : undefined;
        const finOut = financeRes?.success
            ? (financeRes.output as { monthlyBurn?: number; monthlyInflow?: number; liquidReserve?: number } | undefined)
            : undefined;

        const simRes = await bus.dispatchCommand('RunCounterfactualSimulation', {
            label: cleanTopic,
            scenario: cleanTopic,
            horizonMonths: 6,
            initialAgencyScore: agencyOut?.score ?? 50,
            monthlyBurn: finOut?.monthlyBurn ?? 0,
            monthlyIncome: finOut?.monthlyInflow ?? 0,
            reserve: finOut?.liquidReserve ?? 0
        });
        if (simRes.success) {
            simulationOutput = simRes.output ?? null;
            sections.push({
                label: 'Hypothesis',
                source: 'engine:simulation',
                priority: 2,
                content: typeof simRes.output === 'string' ? simRes.output : JSON.stringify(simRes.output ?? {})
            });
        }
    } else {
        sections.push({
            label: 'Hypothesis',
            source: 'chronicle:research',
            priority: 1,
            content: `Counterfactual projection for "${cleanTopic}" pending simulation engine availability.`
        });
    }

    if (memory) {
        const recalled = await memory.recall(cleanTopic, 5);
        sections.push(...memory.toContextSections(recalled));
    }

    if (sections.every(s => s.label !== 'Observed')) {
        sections.unshift({
            label: 'Observed',
            source: 'chronicle:research',
            priority: 2,
            content: `Research query initiated for "${cleanTopic}" with ${knowledgeItems.length} local knowledge match(es).`
        });
    }

    const deliberation = await aiService.council.deliberate({
        topic: `Research synthesis: ${cleanTopic}`,
        purpose: 'research-synthesis',
        sections
    });

    const memoryEntry = memory
        ? await memory.remember({
              source: 'chronicle:research',
              kind: 'research-dossier',
              label: 'Recommendation',
              summary: `Research synthesis for "${cleanTopic}": ${deliberation.verdict.slice(0, 200)}`,
              content: deliberation.verdict,
              tags: ['research', cleanTopic]
          })
        : undefined;

    return {
        topic: cleanTopic,
        knowledgeItems,
        simulationOutput,
        deliberation,
        ...(memoryEntry ? { memoryEntry } : {})
    };
}

export const RunResearchCycle = runResearchCycle;

export function registerResearchChronicle(
    kernel: Kernel,
    services: ChronicleServices = {},
    options: ChronicleOptions = {}
): ChronicleHandle {
    const bus = createChronicleBusHelper(kernel, 'chronicle:research', options);

    bus.subscribe('ResearchSynthesisRequested', event => {
        const payload = (event.payload ?? {}) as { topic?: string; query?: string };
        const topic = (payload.topic ?? payload.query ?? '').trim();
        if (!topic) return;
        bus.enqueue('chronicle:research:cycle', async () => {
            await runResearchCycle(kernel, topic, services);
        });
    });

    return { dispose: bus.dispose, whenIdle: bus.whenIdle };
}

export const ResearchChronicle = registerResearchChronicle;

// ---------------------------------------------------------------------------
// 5. AiChronicle
// ---------------------------------------------------------------------------

export async function runAiBriefing(
    kernel: Kernel,
    aiService: AiService,
    memoryService?: MemoryService
): Promise<AiBriefingResult> {
    const bus = createChronicleBusHelper(kernel, 'chronicle:ai');
    const sections: PromptContextSection[] = [];

    const queries: ReadonlyArray<{ type: string; source: string; label: PromptContextSection['label']; priority: number }> = [
        { type: 'CurrentAgencyState', source: 'engine:agency', label: 'Observed', priority: 5 },
        { type: 'CurrentAgencyScore', source: 'engine:agency:score', label: 'Inferred', priority: 4 },
        { type: 'ActiveConstraints', source: 'engine:agency:constraints', label: 'Observed', priority: 4 },
        { type: 'GetMissionHierarchy', source: 'engine:mission', label: 'Observed', priority: 3 },
        { type: 'HealthStatusQuery', source: 'engine:health', label: 'Observed', priority: 4 }
    ];

    const queryResults = await Promise.all(
        queries.map(async q => ({ q, res: await bus.executeQuery(q.type) }))
    );

    for (const { q, res } of queryResults) {
        if (res?.success && res.output !== undefined) {
            sections.push({
                label: q.label,
                source: q.source,
                priority: q.priority,
                content: typeof res.output === 'string' ? res.output : JSON.stringify(res.output)
            });
        }
    }

    if (memoryService) {
        const recent = await memoryService.recent(5);
        sections.push(...memoryService.toContextSections(recent));
    }

    if (sections.length === 0) {
        sections.push({
            label: 'Observed',
            source: 'kernel',
            priority: 1,
            content: `Kernel state=${kernel.state}, registeredEngines=${kernel.registry.size}.`
        });
    }

    const deliberation = await aiService.council.deliberate({
        topic: 'Agency, Mission, and Health Briefing',
        purpose: 'ai-briefing',
        sections
    });

    const memoryEntry = memoryService
        ? await memoryService.remember({
              source: 'chronicle:ai',
              kind: 'ai-briefing',
              label: 'Recommendation',
              summary: `AI Briefing generated (${deliberation.voices.length} voices, confidence=${deliberation.confidence})`,
              content: deliberation.verdict,
              tags: ['ai', 'briefing']
          })
        : undefined;

    return {
        deliberation,
        sections,
        ...(memoryEntry ? { memoryEntry } : {})
    };
}

export function registerAiChronicle(
    kernel: Kernel,
    services: ChronicleServices = {},
    options: ChronicleOptions = {}
): ChronicleHandle {
    const bus = createChronicleBusHelper(kernel, 'chronicle:ai', options);

    bus.subscribe('ReviewCycleRequested', () => {
        bus.enqueue('chronicle:ai:briefing', async () => {
            const aiService = resolveAiService(kernel, services);
            const memory = resolveMemoryService(kernel, services);
            await runAiBriefing(kernel, aiService, memory);
        });
    });

    return { dispose: bus.dispose, whenIdle: bus.whenIdle };
}

export const AiChronicle = registerAiChronicle;

// ---------------------------------------------------------------------------
// Unified Registration
// ---------------------------------------------------------------------------

export function registerAllChronicles(
    kernel: Kernel,
    services: ChronicleServices = {},
    options: ChronicleOptions = {}
): ChronicleHandle {
    return composeChronicleHandles([
        registerCoreCognitiveChronicle(kernel, options),
        registerFinanceChronicle(kernel, services, options),
        registerHealthChronicle(kernel, services, options),
        registerKnowledgeChronicle(kernel, services, options),
        registerResearchChronicle(kernel, services, options),
        registerAiChronicle(kernel, services, options)
    ]);
}
