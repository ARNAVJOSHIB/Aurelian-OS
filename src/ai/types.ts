// src/ai/types.ts
//
// Phase 7 zero-dependency AI abstraction interfaces (INV-003: no AI output is truth;
// ADR-003: advisory cognitive amplification only).

export interface AiPromptMessage {
    role: 'system' | 'user' | 'context';
    content: string;
}

export interface AiToolDefinition {
    name: string;
    description: string;
    parameters: Record<string, string>;
}

export interface AiCompletionRequest {
    purpose: string;
    messages: readonly AiPromptMessage[];
    tools?: readonly AiToolDefinition[];
    maxTokens?: number;
}

export interface AiResponseMetadata {
    fallbackUsed?: boolean;
    fallbackReason?: string;
    originalProviderId?: string;
    scrubbedOutbound?: boolean;
    latencyMs?: number;
    model?: string;
    provenance?: string[];
}

export interface AiCompletionResponse {
    providerId: string;
    advisory: true;
    output: string;
    confidence: number;
    citations: string[];
    generatedAt: number;
    metadata?: AiResponseMetadata;
}

export interface AiEmbeddingResponse {
    providerId: string;
    dimensions: number;
    vector: number[];
    metadata?: AiResponseMetadata;
}

export interface AiProvider {
    readonly id: string;
    readonly name: string;
    readonly mode: 'local-deterministic' | 'remote-optional';
    complete(request: AiCompletionRequest): Promise<AiCompletionResponse>;
    embed(text: string): Promise<AiEmbeddingResponse>;
}
