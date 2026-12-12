// src/services/AiService.ts
//
// Platform AI Service wrapping an interchangeable AiProvider, bounded PromptAssembler,
// kernel-mediated AiToolRegistry, and multi-perspective AiCouncil (RFC-003 §4.3, RFC-010 §3).

import type { PlatformService } from '../kernel/interfaces/index.ts';
import { AiCouncil } from '../ai/AiCouncil.ts';
import { AiToolRegistry } from '../ai/AiToolRegistry.ts';
import { HttpAiProvider } from '../ai/HttpAiProvider.ts';
import type { HttpAiProviderConfig } from '../ai/HttpAiProvider.ts';
import { LocalHeuristicAiProvider } from '../ai/LocalHeuristicAiProvider.ts';
import { PromptAssembler } from '../ai/PromptAssembler.ts';
import type {
    AssembledPrompt,
    PromptAssemblyInput,
    PromptProvenanceEntry
} from '../ai/PromptAssembler.ts';
import type { AiCompletionResponse, AiProvider } from '../ai/types.ts';

export interface AiServiceOptions {
    assembler?: PromptAssembler;
    tools?: AiToolRegistry;
}

export interface SynthesizedContextResult {
    completion: AiCompletionResponse;
    assembled: AssembledPrompt;
    advisory: true;
    output: string;
    provenance: PromptProvenanceEntry[];
}

function isAiProvider(candidate: AiProvider | HttpAiProviderConfig): candidate is AiProvider {
    return typeof (candidate as AiProvider).complete === 'function' && typeof (candidate as AiProvider).embed === 'function';
}

export class AiService implements PlatformService {
    readonly id = 'service:ai';
    readonly name = 'Platform AI Service';
    readonly version = '1.0.0';
    readonly dependencies = [] as const;

    readonly assembler: PromptAssembler;
    readonly tools: AiToolRegistry;
    readonly council: AiCouncil;
    #provider: AiProvider;

    constructor(provider: AiProvider = new LocalHeuristicAiProvider(), options: AiServiceOptions = {}) {
        this.#provider = provider;
        this.assembler = options.assembler ?? new PromptAssembler();
        this.tools = options.tools ?? new AiToolRegistry();
        this.council = new AiCouncil(() => this.#provider, this.assembler);
    }

    get provider(): AiProvider {
        return this.#provider;
    }

    configureProvider(config: AiProvider | HttpAiProviderConfig): AiProvider {
        this.#provider = isAiProvider(config) ? config : new HttpAiProvider(config);
        return this.#provider;
    }

    async synthesizeWithContext(input: PromptAssemblyInput): Promise<SynthesizedContextResult> {
        const assembled = this.assembler.assemble(input);
        const defs = this.tools.listDefinitions();
        const completion = await this.#provider.complete({
            purpose: assembled.purpose,
            messages: assembled.messages,
            maxTokens: assembled.maxTokens,
            ...(defs.length > 0 ? { tools: defs } : {})
        });

        const enriched: AiCompletionResponse = {
            ...completion,
            citations: [...new Set([...completion.citations, ...assembled.citations])],
            metadata: {
                ...completion.metadata,
                provenance: [
                    ...(completion.metadata?.provenance ?? [`provider:${completion.providerId}`]),
                    ...assembled.citations
                ]
            }
        };

        return {
            completion: enriched,
            assembled,
            advisory: true,
            output: enriched.output,
            provenance: assembled.provenance
        };
    }

    async initialize(): Promise<void> {}
    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}
}
