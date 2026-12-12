// src/chronicles/CoreCognitiveChronicle.ts
//
// Core cross-engine cognitive workflows routed strictly through Kernel buses
// (ARCH-000 §8, ADR-008 §3): never imports concrete Engines or Storage.

import { randomUUID } from 'node:crypto';
import type {
    Command,
    CommandResult,
    Event,
    Kernel,
    Query,
    QueryResult,
    Unsubscribe
} from '../kernel/interfaces/index.ts';

export interface ChronicleHandle {
    dispose(): void;
    whenIdle(): Promise<void>;
}

export interface ChronicleOptions {
    onError?: (source: string, error: unknown) => void;
}

export interface ChronicleBusHelper {
    readonly kernel: Kernel;
    subscribe(eventType: string, handler: (event: Event) => void): void;
    enqueue(source: string, fn: () => Promise<void>): void;
    isDispatchable(): boolean;
    hasCommandHandler(commandType: string): boolean;
    hasQueryHandler(queryType: string): boolean;
    dispatchCommand(type: string, payload: unknown, correlationId?: string): Promise<CommandResult>;
    executeQuery(type: string, payload?: unknown, correlationId?: string): Promise<QueryResult | null>;
    whenIdle(): Promise<void>;
    dispose(): void;
}

export function createChronicleBusHelper(
    kernel: Kernel,
    sourceId: string,
    options: ChronicleOptions = {}
): ChronicleBusHelper {
    const unsubscribers: Unsubscribe[] = [];
    const pending = new Set<Promise<void>>();
    let disposed = false;

    const makeMeta = (correlationId?: string) => ({
        correlationId: correlationId ?? `corr-${randomUUID()}`,
        source: sourceId,
        createdAt: Date.now()
    });

    const isDispatchable = (): boolean =>
        !disposed && (kernel.state === 'Ready' || kernel.state === 'Running');

    const hasCommandHandler = (commandType: string): boolean => {
        const probe: Command = { id: 'probe', type: commandType, payload: {}, metadata: makeMeta('probe') };
        return kernel.registry.getAllEngines().some(engine => engine.canHandle(probe));
    };

    const hasQueryHandler = (queryType: string): boolean => {
        const probe: Query = { id: 'probe', type: queryType, payload: {}, metadata: makeMeta('probe') };
        return kernel.registry.getAllEngines().some(engine => engine.canHandleQuery(probe));
    };

    const dispatchCommand = (type: string, payload: unknown, correlationId?: string): Promise<CommandResult> => {
        const command: Command = {
            id: `cmd-${randomUUID()}`,
            type,
            payload,
            metadata: makeMeta(correlationId)
        };
        return kernel.commandBus.dispatch(command);
    };

    const executeQuery = async (
        type: string,
        payload: unknown = {},
        correlationId?: string
    ): Promise<QueryResult | null> => {
        if (!isDispatchable() || !hasQueryHandler(type)) return null;
        const query: Query = {
            id: `qry-${randomUUID()}`,
            type,
            payload,
            metadata: makeMeta(correlationId)
        };
        return kernel.queryBus.execute(query);
    };

    const enqueue = (reactionSource: string, fn: () => Promise<void>): void => {
        if (disposed) return;
        const task = Promise.resolve()
            .then(async () => {
                if (!isDispatchable()) return;
                await fn();
            })
            .catch(err => {
                options.onError?.(reactionSource, err);
            })
            .finally(() => {
                pending.delete(task);
            });
        pending.add(task);
    };

    const subscribe = (eventType: string, handler: (event: Event) => void): void => {
        if (disposed) return;
        unsubscribers.push(kernel.eventBus.subscribe(eventType, handler));
    };

    const whenIdle = async (): Promise<void> => {
        while (pending.size > 0) {
            await Promise.all(Array.from(pending));
        }
    };

    const dispose = (): void => {
        disposed = true;
        while (unsubscribers.length > 0) {
            const unsub = unsubscribers.pop();
            if (unsub) unsub();
        }
    };

    return {
        kernel,
        subscribe,
        enqueue,
        isDispatchable,
        hasCommandHandler,
        hasQueryHandler,
        dispatchCommand,
        executeQuery,
        whenIdle,
        dispose
    };
}

export function composeChronicleHandles(handles: readonly ChronicleHandle[]): ChronicleHandle {
    return {
        dispose(): void {
            for (const h of handles) h.dispose();
        },
        async whenIdle(): Promise<void> {
            for (const h of handles) await h.whenIdle();
        }
    };
}

export async function recordAgencyObservationAndAssess(
    bus: ChronicleBusHelper,
    observation: {
        dimension: 'clarity' | 'execution' | 'attention' | 'learning' | 'autonomy';
        signal: 'positive' | 'negative' | 'neutral';
        intensity: number;
        summary: string;
        source: string;
        tags?: string[];
    },
    correlationId?: string
): Promise<void> {
    if (!bus.isDispatchable() || !bus.hasCommandHandler('RegisterObservation')) return;
    const obsRes = await bus.dispatchCommand('RegisterObservation', observation, correlationId);
    if (obsRes.success && bus.isDispatchable() && bus.hasCommandHandler('AssessAgency')) {
        await bus.dispatchCommand('AssessAgency', { focusContext: observation.dimension }, correlationId);
    }
}

export function registerCoreCognitiveChronicle(
    kernel: Kernel,
    options: ChronicleOptions = {}
): ChronicleHandle {
    const bus = createChronicleBusHelper(kernel, 'chronicle:core', options);

    // 1. Mission Task completion -> positive execution observation on Agency.
    bus.subscribe('TaskStatusUpdated', event => {
        const payload = (event.payload ?? {}) as { status?: string; title?: string };
        if (payload.status !== 'completed') return;
        bus.enqueue('chronicle:core:mission-to-agency', () =>
            recordAgencyObservationAndAssess(
                bus,
                {
                    dimension: 'execution',
                    signal: 'positive',
                    intensity: 0.65,
                    summary: `Completed task: ${payload.title ?? 'task'}`,
                    source: 'workflow:mission-to-agency'
                },
                event.correlationId
            )
        );
    });

    // 2. Attention focus session completion -> attention observation on Agency.
    bus.subscribe('FocusSessionCompleted', event => {
        const payload = (event.payload ?? {}) as { completedNaturally?: boolean; interruptions?: number };
        const interruptions = payload.interruptions ?? 0;
        const good = payload.completedNaturally === true && interruptions <= 1;
        bus.enqueue('chronicle:core:attention-to-agency', () =>
            recordAgencyObservationAndAssess(
                bus,
                {
                    dimension: 'attention',
                    signal: good ? 'positive' : 'negative',
                    intensity: good ? 0.7 : 0.6,
                    summary: good
                        ? 'Completed protected focus session'
                        : `Interrupted focus session (${interruptions} interruptions)`,
                    source: 'workflow:attention-to-agency'
                },
                event.correlationId
            )
        );
    });

    // 3. Decision review -> clarity observation on Agency.
    bus.subscribe('DecisionReviewed', event => {
        const payload = (event.payload ?? {}) as { qualityScore?: number };
        const score = typeof payload.qualityScore === 'number' ? payload.qualityScore : 0.5;
        bus.enqueue('chronicle:core:decision-to-agency', () =>
            recordAgencyObservationAndAssess(
                bus,
                {
                    dimension: 'clarity',
                    signal: score >= 0.6 ? 'positive' : 'negative',
                    intensity: 0.6,
                    summary: `Reviewed decision outcome (quality=${Math.round(score * 100)}%)`,
                    source: 'workflow:decision-to-agency'
                },
                event.correlationId
            )
        );
    });

    // 4. Reflection lesson promotion -> KnowledgeItem creation.
    bus.subscribe('LessonPromotionRequested', event => {
        const payload = (event.payload ?? {}) as {
            reflectionId?: string;
            title?: string;
            content?: string;
            tags?: string[];
        };
        bus.enqueue('chronicle:core:reflection-to-knowledge', async () => {
            if (!bus.hasCommandHandler('AddKnowledgeItem')) return;
            await bus.dispatchCommand(
                'AddKnowledgeItem',
                {
                    title: payload.title ?? 'Reflected Lesson',
                    kind: 'principle',
                    content: payload.content ?? '',
                    tags: Array.isArray(payload.tags) ? payload.tags : ['reflection'],
                    ...(typeof payload.reflectionId === 'string' && payload.reflectionId.trim()
                        ? { sourceId: payload.reflectionId }
                        : {})
                },
                event.correlationId
            );
        });
    });

    // 5. Context operating mode change -> Kernel attention scheduling policy.
    bus.subscribe('OperatingModeChanged', event => {
        const payload = (event.payload ?? {}) as { mode?: string };
        const protect = payload.mode === 'Deep Work' || payload.mode === 'Focus Mode';
        kernel.setAttentionPolicy({ deferBackground: protect });
    });

    return {
        dispose: bus.dispose,
        whenIdle: bus.whenIdle
    };
}

export const CoreCognitiveChronicle = registerCoreCognitiveChronicle;
