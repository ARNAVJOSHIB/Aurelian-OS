// src/interaction/AurelianRuntime.ts
//
// Interaction Layer coordinator (ARCH-000 §6.2, SDD-004 §3, SDD-005 §3).
// Registers Platform Services (StorageService, AiService, MemoryService, AuthManager, AuditLog,
// PluginManager, SyncService) and ALL Core Cognitive Engines (15 total) with AurelianKernel.
// Delegates cross-engine domain workflows to Chronicle layer (CoreCognitiveChronicle + DomainChronicles).

import { randomUUID } from 'node:crypto';

import { AurelianKernel } from '../kernel/core/AurelianKernel.ts';
import { KernelEvents } from '../kernel/interfaces/index.ts';
import type {
    AttentionPolicy,
    Command,
    CommandPriority,
    CommandResult,
    Event,
    KernelHealth,
    KernelMetrics,
    Query,
    QueryResult,
    Unsubscribe
} from '../kernel/interfaces/index.ts';

import { StorageService } from '../services/StorageService.ts';
import { AiService } from '../services/AiService.ts';
import { MemoryService } from '../services/MemoryService.ts';
import { AuthManager } from '../security/AuthManager.ts';
import { AuditLog } from '../security/AuditLog.ts';
import { PluginManager } from '../plugins/PluginPlatform.ts';
import { SyncService } from '../sync/SyncService.ts';

import { AgencyEngine } from '../engines/agency/AgencyEngine.ts';
import {
    ActiveConstraintsQuery,
    AgencyEvents,
    AssessAgencyCommand,
    AssessmentConfidenceQuery,
    CurrentAgencyScoreQuery,
    CurrentAgencyStateQuery,
    HistoricalAgencyTrendQuery,
    RecommendedInterventionsQuery,
    RegisterObservationCommand
} from '../engines/agency/types.ts';
import type { AgencyStores, RegisterObservationInput } from '../engines/agency/types.ts';

import { DecisionEngine } from '../engines/decision/DecisionEngine.ts';
import { DecisionEvents, ListDecisionsQuery } from '../engines/decision/types.ts';

import { AttentionEngine } from '../engines/attention/AttentionEngine.ts';
import {
    AttentionEvents,
    AttentionMetricsQuery,
    CurrentFocusStateQuery,
    FocusSessionHistoryQuery
} from '../engines/attention/types.ts';

import { ContextEngine } from '../engines/context/ContextEngine.ts';
import { ContextEvents, CurrentCognitiveContextQuery } from '../engines/context/types.ts';

import { MissionEngine } from '../engines/mission/MissionEngine.ts';
import {
    ActiveCommitmentsQuery,
    GetMissionHierarchyQuery,
    MissionEvents
} from '../engines/mission/types.ts';

import { ReflectionEngine } from '../engines/reflection/ReflectionEngine.ts';
import {
    ListReflectionsQuery,
    ReflectionEvents,
    ReflectionSummaryQuery
} from '../engines/reflection/types.ts';

import { KnowledgeEngine } from '../engines/knowledge/KnowledgeEngine.ts';
import {
    AddKnowledgeItemCommand,
    GetKnowledgeGraphQuery,
    KnowledgeEvents,
    SearchKnowledgeQuery
} from '../engines/knowledge/types.ts';

import { LearningEngine } from '../engines/learning/LearningEngine.ts';
import {
    LearningEvents,
    LearningProgressQuery
} from '../engines/learning/LearningEngine.ts';

import { EvolutionEngine } from '../engines/evolution/EvolutionEngine.ts';
import {
    EvolutionEvents,
    EvolutionSummaryQuery
} from '../engines/evolution/EvolutionEngine.ts';

import { HealthEngine } from '../engines/health/HealthEngine.ts';
import {
    HealthEvents,
    HealthStatusQuery
} from '../engines/health/HealthEngine.ts';

import { FinanceEngine } from '../engines/finance/FinanceEngine.ts';
import {
    FinanceEvents,
    FinanceOverviewQuery
} from '../engines/finance/FinanceEngine.ts';

import { RelationshipEngine } from '../engines/relationship/RelationshipEngine.ts';
import {
    RelationshipEvents,
    RelationshipNetworkQuery
} from '../engines/relationship/RelationshipEngine.ts';

import { IdentityEngine } from '../engines/identity/IdentityEngine.ts';
import {
    IdentityEvents,
    IdentityCharterQuery
} from '../engines/identity/IdentityEngine.ts';

import { RulesEngine } from '../engines/rules/RulesEngine.ts';
import {
    RulesEvents,
    ListOperatingRulesQuery
} from '../engines/rules/RulesEngine.ts';

import { SimulationEngine } from '../engines/simulation/SimulationEngine.ts';
import {
    SimulationEvents,
    ListSimulationsQuery
} from '../engines/simulation/SimulationEngine.ts';

import {
    registerAllChronicles,
    type ChronicleServices
} from '../chronicles/DomainChronicles.ts';
import { type ChronicleHandle } from '../chronicles/CoreCognitiveChronicle.ts';

const OBSERVED_EVENT_TYPES = [
    KernelEvents.Booted,
    KernelEvents.ServiceRegistered,
    KernelEvents.EngineRegistered,
    KernelEvents.IntentDispatched,
    KernelEvents.Shutdown,
    KernelEvents.EnteredSafeMode,
    KernelEvents.StateChanged,
    AgencyEvents.ObservationRegistered,
    AgencyEvents.AgencyAssessed,
    AgencyEvents.AgencyChanged,
    AgencyEvents.InterventionRecommended,
    AgencyEvents.InterventionAccepted,
    AgencyEvents.InterventionRejected,
    AgencyEvents.InterventionCompleted,
    AgencyEvents.AgencyTrendUpdated,
    DecisionEvents.DecisionCreated,
    DecisionEvents.DecisionCommitted,
    DecisionEvents.DecisionReviewed,
    AttentionEvents.FocusSessionStarted,
    AttentionEvents.InterruptionRecorded,
    AttentionEvents.FocusSessionCompleted,
    AttentionEvents.AttentionBudgetUpdated,
    ContextEvents.OperatingModeChanged,
    ContextEvents.CognitiveContextUpdated,
    ContextEvents.WorkingMemoryUpdated,
    MissionEvents.MissionCreated,
    MissionEvents.ProjectCreated,
    MissionEvents.TaskCreated,
    MissionEvents.TaskStatusUpdated,
    MissionEvents.MissionProgressUpdated,
    MissionEvents.MissionLifecycleChanged,
    ReflectionEvents.ReflectionRecorded,
    ReflectionEvents.LessonPromotionRequested,
    KnowledgeEvents.KnowledgeItemCreated,
    KnowledgeEvents.KnowledgeItemUpdated,
    KnowledgeEvents.KnowledgeLinked,
    LearningEvents.LearningTopicAdded,
    LearningEvents.PracticeSessionRecorded,
    LearningEvents.RecallReviewed,
    EvolutionEvents.ExperimentCreated,
    EvolutionEvents.ExperimentEvaluated,
    EvolutionEvents.HabitTickRecorded,
    HealthEvents.HealthMetricLogged,
    HealthEvents.RecoveryChecked,
    HealthEvents.RecoveryAlertRaised,
    FinanceEvents.FinanceEntryRecorded,
    FinanceEvents.ReserveSnapshotUpdated,
    FinanceEvents.RunwayAlertRaised,
    RelationshipEvents.ContactUpserted,
    RelationshipEvents.RelationshipTouchLogged,
    IdentityEvents.CoreValueDefined,
    IdentityEvents.AlignmentChecked,
    RulesEvents.OperatingRuleUpserted,
    RulesEvents.OperatingRulesEvaluated,
    SimulationEvents.SimulationCompleted
] as const;

const MAX_RECENT_EVENTS = 300;

export interface AurelianRuntimeOptions {
    /** SQLite file path, ':memory:', or null for pure in-memory repositories. Defaults to ':memory:'. */
    dbPath?: string | null;
    /** Optional explicit store overrides for AgencyEngine testing. */
    agencyStores?: Partial<AgencyStores>;
    /** Optional passphrase to initialize AuthManager (>= 8 chars). */
    authPassphrase?: string;
    /** Auth mode: 'open-local' (default) or 'token-required'. */
    authMode?: 'open-local' | 'token-required';
}

export interface DashboardSnapshot {
    generatedAt: number;
    storageMode: 'sqlite' | 'memory';
    kernel: {
        health: KernelHealth;
        metrics: KernelMetrics;
        attentionPolicy: AttentionPolicy;
    };
    agency: {
        state: unknown;
        score: unknown;
        trend: unknown;
        constraints: unknown;
        interventions: unknown;
        confidence: unknown;
    };
    missions: {
        hierarchy: unknown;
        activeCommitments: unknown;
    };
    decisions: {
        list: unknown;
    };
    attention: {
        focusState: unknown;
        metrics: unknown;
        history: unknown;
    };
    context: unknown;
    reflections: {
        list: unknown;
        summary: unknown;
    };
    knowledge: {
        graph: unknown;
        searchBackend: string;
    };
    learning: { progress: unknown };
    evolution: { summary: unknown };
    health: { status: unknown };
    finance: { overview: unknown };
    relationship: { network: unknown };
    identity: { charter: unknown };
    rules: { rules: unknown };
    simulation: { history: unknown };
    recentEvents: Event[];
    isolatedFailures: ReturnType<AurelianKernel['failures']['recent']>;
}

export class AurelianRuntime {
    readonly kernel: AurelianKernel;
    readonly storageService: StorageService;
    readonly aiService: AiService;
    readonly memoryService: MemoryService;
    readonly authManager: AuthManager;
    readonly auditLog: AuditLog;
    readonly pluginManager: PluginManager;
    readonly syncService: SyncService;

    readonly agencyEngine: AgencyEngine;
    readonly decisionEngine: DecisionEngine;
    readonly attentionEngine: AttentionEngine;
    readonly contextEngine: ContextEngine;
    readonly missionEngine: MissionEngine;
    readonly reflectionEngine: ReflectionEngine;
    readonly knowledgeEngine: KnowledgeEngine;
    readonly learningEngine: LearningEngine;
    readonly evolutionEngine: EvolutionEngine;
    readonly healthEngine: HealthEngine;
    readonly financeEngine: FinanceEngine;
    readonly relationshipEngine: RelationshipEngine;
    readonly identityEngine: IdentityEngine;
    readonly rulesEngine: RulesEngine;
    readonly simulationEngine: SimulationEngine;

    readonly #chronicleHandles: ChronicleHandle[] = [];
    readonly #recentEvents: Event[] = [];
    readonly #listeners = new Set<(event: Event) => void>();
    readonly #unsubscribers: Unsubscribe[] = [];
    readonly #pendingReactions = new Set<Promise<void>>();

    constructor(options: AurelianRuntimeOptions | Partial<AgencyStores> = {}) {
        const isAgencyStores =
            'observations' in options ||
            'assessments' in options ||
            'constraints' in options ||
            'interventions' in options;
        const opts: AurelianRuntimeOptions = isAgencyStores
            ? { dbPath: null, agencyStores: options as Partial<AgencyStores> }
            : (options as AurelianRuntimeOptions);

        this.kernel = new AurelianKernel();
        this.storageService = new StorageService(opts.dbPath === undefined ? ':memory:' : opts.dbPath);
        this.aiService = new AiService();
        this.memoryService = new MemoryService(
            this.storageService.mode === 'sqlite'
                ? this.storageService.collection('episodic_memory')
                : undefined
        );
        this.auditLog = new AuditLog(
            this.storageService.mode === 'sqlite'
                ? this.storageService.manager
                : null
        );
        this.authManager = new AuthManager({
            authMode: opts.authMode ?? 'open-local',
            identityRepo: this.storageService.mode === 'sqlite'
                ? this.storageService.collection('auth_identity')
                : undefined,
            auditLog: this.auditLog
        });
        this.pluginManager = new PluginManager({
            kernel: this.kernel,
            storageService: this.storageService,
            aiService: this.aiService,
            auditLog: this.auditLog
        });
                this.syncService = new SyncService({
            deviceId: `aurelian-${randomUUID().slice(0, 8)}`,
            db: this.storageService.mode === 'sqlite'
                ? this.storageService.manager
                : null,
            conflictPolicy: 'manual'
        });

        this.kernel.services.register(this.storageService);
        this.kernel.services.register(this.aiService);
        this.kernel.services.register(this.memoryService);
        this.kernel.services.register(this.authManager);
        this.kernel.services.register(this.auditLog);
        this.kernel.services.register(this.pluginManager);
        this.kernel.services.register(this.syncService);

        this.agencyEngine = new AgencyEngine(
            opts.agencyStores ?? {
                observations: this.storageService.createRepository('agency_observations'),
                assessments: this.storageService.createRepository('agency_assessments'),
                constraints: this.storageService.createRepository('agency_constraints'),
                interventions: this.storageService.createRepository('agency_interventions')
            }
        );

        this.decisionEngine = new DecisionEngine({
            decisions: this.storageService.createRepository('decisions')
        });

        this.attentionEngine = new AttentionEngine({
            sessions: this.storageService.createRepository('attention_sessions'),
            budgets: this.storageService.createRepository('attention_budgets')
        });

        this.contextEngine = new ContextEngine({
            contexts: this.storageService.createRepository('context_records')
        });

        this.missionEngine = new MissionEngine({
            missions: this.storageService.createRepository('missions'),
            projects: this.storageService.createRepository('projects'),
            tasks: this.storageService.createRepository('tasks')
        });

        this.reflectionEngine = new ReflectionEngine({
            reflections: this.storageService.createRepository('reflections')
        });

        this.knowledgeEngine = new KnowledgeEngine({
            items: this.storageService.createRepository('knowledge_items'),
            links: this.storageService.createRepository('knowledge_links'),
            searchIndex: this.storageService.knowledgeIndex ?? undefined
        });

        this.learningEngine = new LearningEngine({
            topics: this.storageService.collection('learning_topics'),
            sessions: this.storageService.collection('practice_sessions')
        });

        this.evolutionEngine = new EvolutionEngine({
            experiments: this.storageService.collection('experiments'),
            habits: this.storageService.collection('habits')
        });

        this.healthEngine = new HealthEngine({
            metrics: this.storageService.collection('health_metrics'),
            checks: this.storageService.collection('recovery_checks')
        });

        this.financeEngine = new FinanceEngine({
            entries: this.storageService.collection('finance_entries'),
            reserves: this.storageService.collection('reserve_snapshots')
        });

        this.relationshipEngine = new RelationshipEngine({
            contacts: this.storageService.collection('contacts'),
            touches: this.storageService.collection('relationship_touches')
        });

        this.identityEngine = new IdentityEngine({
            values: this.storageService.collection('core_values'),
            checks: this.storageService.collection('alignment_checks')
        });

        this.rulesEngine = new RulesEngine({
            rules: this.storageService.collection('operating_rules')
        });

        this.simulationEngine = new SimulationEngine({
            simulations: this.storageService.collection('simulations')
        });

        for (const engine of [
            this.agencyEngine,
            this.decisionEngine,
            this.attentionEngine,
            this.contextEngine,
            this.missionEngine,
            this.reflectionEngine,
            this.knowledgeEngine,
            this.learningEngine,
            this.evolutionEngine,
            this.healthEngine,
            this.financeEngine,
            this.relationshipEngine,
            this.identityEngine,
            this.rulesEngine,
            this.simulationEngine
        ]) {
            this.kernel.registry.register(engine);
        }

        this.#subscribeEvents();
        this.#wireCrossEngineWorkflows();
        this.#registerChronicles();
    }

    #registerChronicles(): void {
        const services: ChronicleServices = {
            aiService: this.aiService,
            memoryService: this.memoryService
        };
        this.#chronicleHandles.push(registerAllChronicles(this.kernel, services));
    }

    async boot(): Promise<void> {
        await this.kernel.boot();
    }

    async awaitReactions(): Promise<void> {
        while (this.#pendingReactions.size > 0) {
            await Promise.all(Array.from(this.#pendingReactions));
        }
    }

    async shutdown(): Promise<void> {
        await this.awaitReactions();
        for (const handle of this.#chronicleHandles) {
            handle.dispose();
        }
        this.#chronicleHandles.length = 0;
        await this.kernel.shutdown();
    }

    onEvent(listener: (event: Event) => void): Unsubscribe {
        this.#listeners.add(listener);
        return () => {
            this.#listeners.delete(listener);
        };
    }

    getRecentEvents(): Event[] {
        return [...this.#recentEvents];
    }

    async dispatchIntent(
        type: string,
        payload: unknown = {},
        options: {
            source?: string;
            correlationId?: string;
            causationId?: string;
            priority?: CommandPriority;
            awaitReactions?: boolean;
        } = {}
    ): Promise<CommandResult> {
        const command: Command = {
            id: `cmd-${randomUUID()}`,
            type,
            payload,
            metadata: {
                correlationId: options.correlationId ?? `corr-${randomUUID()}`,
                source: options.source ?? 'interaction:web',
                createdAt: Date.now()
            }
        };
        if (options.causationId !== undefined) command.metadata.causationId = options.causationId;
        if (options.priority !== undefined) command.metadata.priority = options.priority;

        const res = await this.kernel.commandBus.dispatch(command);
        if (options.awaitReactions !== false) {
            await this.awaitReactions();
        }
        return res;
    }

    async submitObservationIntent(
        input: RegisterObservationInput,
        source = 'interaction:web',
        awaitReactions = true
    ): Promise<{ observationResult: CommandResult; assessmentResult: CommandResult | null }> {
        const correlationId = `corr-${randomUUID()}`;
        const obsCommand: Command = {
            id: `cmd-${randomUUID()}`,
            type: RegisterObservationCommand,
            payload: input,
            metadata: {
                correlationId,
                source,
                createdAt: Date.now()
            }
        };
        const observationResult = await this.kernel.commandBus.dispatch(obsCommand);
        if (!observationResult.success) {
            return { observationResult, assessmentResult: null };
        }

        const assessmentResult = await this.dispatchIntent(
            AssessAgencyCommand,
            { focusContext: input.dimension },
            {
                source,
                correlationId,
                causationId: obsCommand.id,
                awaitReactions
            }
        );

        return { observationResult, assessmentResult };
    }

    async query(type: string, payload: unknown = {}, source = 'interaction:web'): Promise<QueryResult> {
        const q: Query = {
            id: `qry-${randomUUID()}`,
            type,
            payload,
            metadata: {
                correlationId: `corr-${randomUUID()}`,
                source,
                createdAt: Date.now()
            }
        };
        return this.kernel.queryBus.execute(q);
    }

    async getDashboardSnapshot(): Promise<DashboardSnapshot> {
        const [
            stateRes,
            scoreRes,
            trendRes,
            constraintsRes,
            interventionsRes,
            confidenceRes,
            hierarchyRes,
            commitmentsRes,
            decisionsRes,
            focusStateRes,
            attentionMetricsRes,
            focusHistoryRes,
            contextRes,
            reflectionsRes,
            reflectionSummaryRes,
            graphRes,
            searchMetaRes,
            learningRes,
            evolutionRes,
            healthRes,
            financeRes,
            relationshipRes,
            identityRes,
            rulesRes,
            simulationRes
        ] = await Promise.all([
            this.query(CurrentAgencyStateQuery),
            this.query(CurrentAgencyScoreQuery),
            this.query(HistoricalAgencyTrendQuery),
            this.query(ActiveConstraintsQuery),
            this.query(RecommendedInterventionsQuery),
            this.query(AssessmentConfidenceQuery),
            this.query(GetMissionHierarchyQuery),
            this.query(ActiveCommitmentsQuery),
            this.query(ListDecisionsQuery),
            this.query(CurrentFocusStateQuery),
            this.query(AttentionMetricsQuery),
            this.query(FocusSessionHistoryQuery),
            this.query(CurrentCognitiveContextQuery),
            this.query(ListReflectionsQuery),
            this.query(ReflectionSummaryQuery),
            this.query(GetKnowledgeGraphQuery),
            this.query(SearchKnowledgeQuery, { query: '' }),
            this.query(LearningProgressQuery),
            this.query(EvolutionSummaryQuery),
            this.query(HealthStatusQuery),
            this.query(FinanceOverviewQuery),
            this.query(RelationshipNetworkQuery),
            this.query(IdentityCharterQuery),
            this.query(ListOperatingRulesQuery),
            this.query(ListSimulationsQuery)
        ]);

        const backend = (searchMetaRes.output as { backend?: string } | undefined)?.backend ?? 'in-memory-bm25';

        return {
            generatedAt: Date.now(),
            storageMode: this.storageService.mode,
            kernel: {
                health: this.kernel.getHealth(),
                metrics: this.kernel.getMetrics(),
                attentionPolicy: this.kernel.getAttentionPolicy()
            },
            agency: {
                state: stateRes.output ?? null,
                score: scoreRes.output ?? null,
                trend: trendRes.output ?? null,
                constraints: constraintsRes.output ?? null,
                interventions: interventionsRes.output ?? null,
                confidence: confidenceRes.output ?? null
            },
            missions: {
                hierarchy: hierarchyRes.output ?? null,
                activeCommitments: commitmentsRes.output ?? null
            },
            decisions: {
                list: decisionsRes.output ?? null
            },
            attention: {
                focusState: focusStateRes.output ?? null,
                metrics: attentionMetricsRes.output ?? null,
                history: focusHistoryRes.output ?? null
            },
            context: contextRes.output ?? null,
            reflections: {
                list: reflectionsRes.output ?? null,
                summary: reflectionSummaryRes.output ?? null
            },
            knowledge: {
                graph: graphRes.output ?? null,
                searchBackend: backend
            },
            learning: { progress: learningRes.output ?? null },
            evolution: { summary: evolutionRes.output ?? null },
            health: { status: healthRes.output ?? null },
            finance: { overview: financeRes.output ?? null },
            relationship: { network: relationshipRes.output ?? null },
            identity: { charter: identityRes.output ?? null },
            rules: { rules: rulesRes.output ?? null },
            simulation: { history: simulationRes.output ?? null },
            recentEvents: this.getRecentEvents(),
            isolatedFailures: this.kernel.failures.recent()
        };
    }

    #enqueueReaction(fn: () => Promise<void>): void {
        const task = Promise.resolve()
            .then(fn)
            .catch(err => {
                this.kernel.failures.record('interaction:reaction', err);
            })
            .finally(() => {
                this.#pendingReactions.delete(task);
            });
        this.#pendingReactions.add(task);
    }

    #wireCrossEngineWorkflows(): void {
        this.#unsubscribers.push(
            this.kernel.eventBus.subscribe(MissionEvents.TaskStatusUpdated, event => {
                const payload = event.payload as { status?: string; title?: string };
                if (payload?.status !== 'completed') return;
                this.#enqueueReaction(async () => {
                    if (this.kernel.state !== 'Ready' && this.kernel.state !== 'Running') return;
                    await this.submitObservationIntent(
                        {
                            dimension: 'execution',
                            signal: 'positive',
                            intensity: 0.65,
                            summary: `Completed task: ${payload.title ?? 'task'}`,
                            source: 'workflow:mission-to-agency'
                        },
                        'interaction:workflow',
                        false
                    );
                });
            })
        );

        this.#unsubscribers.push(
            this.kernel.eventBus.subscribe(AttentionEvents.FocusSessionCompleted, event => {
                const payload = event.payload as { completedNaturally?: boolean; interruptions?: number };
                this.#enqueueReaction(async () => {
                    if (this.kernel.state !== 'Ready' && this.kernel.state !== 'Running') return;
                    const good = payload.completedNaturally === true && (payload.interruptions ?? 0) <= 1;
                    await this.submitObservationIntent(
                        {
                            dimension: 'attention',
                            signal: good ? 'positive' : 'negative',
                            intensity: good ? 0.7 : 0.6,
                            summary: good
                                ? 'Completed protected focus session'
                                : `Interrupted focus session (${payload.interruptions ?? 0} interruptions)`,
                            source: 'workflow:attention-to-agency'
                        },
                        'interaction:workflow',
                        false
                    );
                });
            })
        );

        this.#unsubscribers.push(
            this.kernel.eventBus.subscribe(DecisionEvents.DecisionReviewed, event => {
                const payload = event.payload as { qualityScore?: number };
                this.#enqueueReaction(async () => {
                    if (this.kernel.state !== 'Ready' && this.kernel.state !== 'Running') return;
                    const score = payload.qualityScore ?? 0.5;
                    await this.submitObservationIntent(
                        {
                            dimension: 'clarity',
                            signal: score >= 0.6 ? 'positive' : 'negative',
                            intensity: 0.6,
                            summary: `Reviewed decision outcome (quality=${Math.round(score * 100)}%)`,
                            source: 'workflow:decision-to-agency'
                        },
                        'interaction:workflow',
                        false
                    );
                });
            })
        );

        this.#unsubscribers.push(
            this.kernel.eventBus.subscribe(ReflectionEvents.LessonPromotionRequested, event => {
                const payload = event.payload as {
                    reflectionId?: string;
                    title?: string;
                    content?: string;
                    tags?: string[];
                };
                this.#enqueueReaction(async () => {
                    if (this.kernel.state !== 'Ready' && this.kernel.state !== 'Running') return;
                    await this.dispatchIntent(
                        AddKnowledgeItemCommand,
                        {
                            title: payload.title ?? 'Reflected Lesson',
                            kind: 'principle',
                            content: payload.content ?? '',
                            tags: payload.tags ?? ['reflection'],
                            sourceId: payload.reflectionId
                        },
                        { source: 'interaction:workflow', correlationId: event.correlationId, awaitReactions: false }
                    );
                });
            })
        );

        this.#unsubscribers.push(
            this.kernel.eventBus.subscribe(ContextEvents.OperatingModeChanged, event => {
                const payload = event.payload as { mode?: string };
                const protect = payload.mode === 'Deep Work' || payload.mode === 'Focus Mode';
                this.kernel.setAttentionPolicy({ deferBackground: protect });
            })
        );
    }

    #subscribeEvents(): void {
        for (const eventType of OBSERVED_EVENT_TYPES) {
            const unsub = this.kernel.eventBus.subscribe(eventType, event => {
                this.#recentEvents.push(event);
                if (this.#recentEvents.length > MAX_RECENT_EVENTS) {
                    this.#recentEvents.shift();
                }
                for (const listener of this.#listeners) {
                    try {
                        listener(event);
                    } catch {
                        // Stream listeners are isolated from the runtime event bus.
                    }
                }
            });
            this.#unsubscribers.push(unsub);
        }
    }

    disposeListeners(): void {
        while (this.#unsubscribers.length > 0) {
            const unsub = this.#unsubscribers.pop();
            if (unsub) unsub();
        }
        this.#listeners.clear();
    }
}