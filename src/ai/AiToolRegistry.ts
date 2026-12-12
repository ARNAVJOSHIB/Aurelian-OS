// src/ai/AiToolRegistry.ts
//
// Kernel-mediated AI tool registry (RFC-010 §3, ADR-003).
// Read-only queries execute via kernel.queryBus; mutating commands are strictly
// confirmation-gated and never bypass human approval.

import { randomUUID } from 'node:crypto';
import type { Kernel, Query } from '../kernel/interfaces/index.ts';
import type { AiToolDefinition } from './types.ts';

export interface KernelQueryToolSpec {
    name: string;
    queryType: string;
    description: string;
    parameters?: Record<string, string>;
    kernel?: Kernel;
    source?: string;
}

export interface AdvisoryCommandToolSpec {
    name: string;
    commandType: string;
    description: string;
    parameters?: Record<string, string>;
    defaultRationale?: string;
}

export type ToolExecutionResult =
    | {
          status: 'executed';
          confirmationRequired: false;
          toolName: string;
          output: unknown;
      }
    | {
          status: 'confirmation_required';
          confirmationRequired: true;
          advisory: true;
          toolName: string;
          rationale: string;
          command: {
              type: string;
              payload: Record<string, unknown>;
          };
      }
    | {
          status: 'error';
          confirmationRequired: false;
          toolName: string;
          error: string;
      };

type RegisteredTool =
    | { kind: 'query'; spec: KernelQueryToolSpec; kernel: Kernel }
    | { kind: 'advisory_command'; spec: AdvisoryCommandToolSpec };

export class AiToolRegistry {
    readonly #kernel?: Kernel;
    readonly #tools = new Map<string, RegisteredTool>();

    constructor(kernel?: Kernel) {
        this.#kernel = kernel;
    }

    registerKernelQueryTool(spec: KernelQueryToolSpec): this;
    registerKernelQueryTool(kernel: Kernel, spec: Omit<KernelQueryToolSpec, 'kernel'>): this;
    registerKernelQueryTool(
        arg1: Kernel | KernelQueryToolSpec,
        arg2?: Omit<KernelQueryToolSpec, 'kernel'>
    ): this {
        const spec: KernelQueryToolSpec =
            arg2 !== undefined ? { ...arg2, kernel: arg1 as Kernel } : (arg1 as KernelQueryToolSpec);
        const name = spec.name.trim();
        if (!name || !spec.queryType.trim()) {
            throw new Error('Kernel query tool requires non-empty name and queryType.');
        }
        const kernel = spec.kernel ?? this.#kernel;
        if (!kernel) {
            throw new Error(`Kernel query tool "${name}" requires a Kernel instance.`);
        }
        this.#tools.set(name, { kind: 'query', spec: { ...spec, name }, kernel });
        return this;
    }

    registerAdvisoryCommandTool(spec: AdvisoryCommandToolSpec): this {
        const name = spec.name.trim();
        if (!name || !spec.commandType.trim()) {
            throw new Error('Advisory command tool requires non-empty name and commandType.');
        }
        this.#tools.set(name, { kind: 'advisory_command', spec: { ...spec, name } });
        return this;
    }

    has(name: string): boolean {
        return this.#tools.has(name);
    }

    listDefinitions(): AiToolDefinition[] {
        return Array.from(this.#tools.values(), entry => ({
            name: entry.spec.name,
            description: entry.spec.description,
            parameters: { ...(entry.spec.parameters ?? {}) }
        }));
    }

    async execute(
        name: string,
        args: Record<string, unknown> = {},
        context: { correlationId?: string; source?: string } = {}
    ): Promise<ToolExecutionResult> {
        const entry = this.#tools.get(name);
        if (!entry) {
            return {
                status: 'error',
                confirmationRequired: false,
                toolName: name,
                error: `Unknown tool "${name}".`
            };
        }

        if (entry.kind === 'advisory_command') {
            const rawRationale = args['rationale'];
            const rationale =
                typeof rawRationale === 'string' && rawRationale.trim().length > 0
                    ? rawRationale.trim()
                    : (entry.spec.defaultRationale ??
                      `Advisory command proposal for ${entry.spec.commandType}; requires explicit human approval per ADR-003.`);

            return {
                status: 'confirmation_required',
                confirmationRequired: true,
                advisory: true,
                toolName: name,
                rationale,
                command: {
                    type: entry.spec.commandType,
                    payload: { ...args }
                }
            };
        }

        const query: Query = {
            id: `qry-${randomUUID()}`,
            type: entry.spec.queryType,
            payload: { ...args },
            metadata: {
                correlationId: context.correlationId ?? `corr-${randomUUID()}`,
                source: context.source ?? entry.spec.source ?? `ai:tool:${name}`,
                createdAt: Date.now()
            }
        };

        try {
            const res = await entry.kernel.queryBus.execute(query);
            if (!res.success) {
                return {
                    status: 'error',
                    confirmationRequired: false,
                    toolName: name,
                    error: res.error?.message ?? `Query "${entry.spec.queryType}" failed.`
                };
            }
            return {
                status: 'executed',
                confirmationRequired: false,
                toolName: name,
                output: res.output
            };
        } catch (err) {
            return {
                status: 'error',
                confirmationRequired: false,
                toolName: name,
                error: err instanceof Error ? err.message : String(err)
            };
        }
    }
}

export function registerDefaultCognitiveTools(registry: AiToolRegistry, kernel: Kernel): AiToolRegistry {
    const readQueries: ReadonlyArray<[string, string, string, Record<string, string>?]> = [
        ['agency_state', 'CurrentAgencyState', 'Read current multidimensional agency state and observation count'],
        ['agency_score', 'CurrentAgencyScore', 'Read derived observational agency score and dimension breakdown'],
        ['active_constraints', 'ActiveConstraints', 'List active agency constraints'],
        ['mission_hierarchy', 'GetMissionHierarchy', 'Inspect active missions, projects, and tasks', { missionId: 'optional string' }],
        ['search_knowledge', 'SearchKnowledge', 'Search local knowledge base', { query: 'string', limit: 'optional number' }],
        ['health_status', 'HealthStatusQuery', 'Read current health recovery capacity and burnout risk'],
        ['finance_overview', 'FinanceOverviewQuery', 'Read local financial runway and reserve snapshot']
    ];

    for (const [name, queryType, description, parameters] of readQueries) {
        registry.registerKernelQueryTool({ kernel, name, queryType, description, parameters });
    }

    const advisoryCommands: ReadonlyArray<[string, string, string, Record<string, string>?]> = [
        ['propose_intervention_decision', 'EvaluateIntervention', 'Stage an accept/reject/complete proposal for an agency intervention', { interventionId: 'string', decision: 'accept|reject|complete' }],
        ['propose_knowledge_item', 'AddKnowledgeItem', 'Stage a new knowledge item draft for human confirmation', { title: 'string', kind: 'string', content: 'string' }],
        ['propose_operating_mode', 'SetOperatingMode', 'Stage an operating mode shift for human confirmation', { mode: 'string' }]
    ];

    for (const [name, commandType, description, parameters] of advisoryCommands) {
        registry.registerAdvisoryCommandTool({ name, commandType, description, parameters });
    }

    return registry;
}
