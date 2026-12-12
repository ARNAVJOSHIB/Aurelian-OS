// src/ai/HttpAiProvider.ts
//
// Zero-dependency HTTP AI provider supporting local Ollama and OpenAI-compatible
// endpoints over native fetch, with outbound secret scrubbing and deterministic fallback.

import { LocalHeuristicAiProvider } from './LocalHeuristicAiProvider.ts';
import { scrubSensitiveText } from './safety.ts';
import type {
    AiCompletionRequest,
    AiCompletionResponse,
    AiEmbeddingResponse,
    AiPromptMessage,
    AiProvider
} from './types.ts';

export type HttpProviderKind = 'ollama' | 'openai-compatible';

export interface HttpAiProviderConfig {
    providerKind: HttpProviderKind;
    baseUrl: string;
    model: string;
    embedModel?: string;
    apiKey?: string;
    timeoutMs?: number;
    scrubOutbound?: boolean;
    fallback?: AiProvider;
    id?: string;
    name?: string;
}

const DEFAULT_TIMEOUT_MS = 10_000;

function normalizeBaseUrl(raw: string): string {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Unsupported HttpAiProvider URL protocol "${parsed.protocol}". Expected http: or https:.`);
    }
    return raw.replace(/\/+$/, '');
}

function toWireRole(role: AiPromptMessage['role']): 'system' | 'user' {
    return role === 'system' ? 'system' : 'user';
}

function extractChatText(kind: HttpProviderKind, body: unknown): string | null {
    if (body === null || typeof body !== 'object') return null;
    const rec = body as Record<string, unknown>;
    if (kind === 'ollama') {
        const msg = rec['message'];
        if (msg !== null && typeof msg === 'object') {
            const content = (msg as Record<string, unknown>)['content'];
            if (typeof content === 'string' && content.trim()) return content.trim();
        }
        if (typeof rec['response'] === 'string' && rec['response'].trim()) return rec['response'].trim();
        return null;
    }

    const choices = rec['choices'];
    if (!Array.isArray(choices) || choices.length === 0) return null;
    const first = choices[0] as Record<string, unknown> | undefined;
    const msg = first?.['message'];
    if (msg !== null && typeof msg === 'object') {
        const content = (msg as Record<string, unknown>)['content'];
        if (typeof content === 'string' && content.trim()) return content.trim();
    }
    if (typeof first?.['text'] === 'string' && first['text'].trim()) return first['text'].trim();
    return null;
}

function extractEmbedding(kind: HttpProviderKind, body: unknown): number[] | null {
    if (body === null || typeof body !== 'object') return null;
    const rec = body as Record<string, unknown>;
    const raw =
        kind === 'ollama'
            ? (rec['embedding'] ?? (Array.isArray(rec['embeddings']) ? rec['embeddings'][0] : undefined))
            : (Array.isArray(rec['data']) ? (rec['data'][0] as Record<string, unknown> | undefined)?.['embedding'] : undefined);

    if (!Array.isArray(raw) || raw.length === 0) return null;
    const nums = raw.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return nums.length === raw.length ? nums : null;
}

export class HttpAiProvider implements AiProvider {
    readonly id: string;
    readonly name: string;
    readonly mode = 'remote-optional' as const;

    readonly #config: HttpAiProviderConfig;
    readonly #baseUrl: string;
    readonly #timeoutMs: number;
    readonly #scrubOutbound: boolean;
    readonly #fallback: AiProvider;

    constructor(config: HttpAiProviderConfig) {
        if (!config.model || !config.model.trim()) {
            throw new Error('HttpAiProvider requires a non-empty model name.');
        }
        this.#config = { ...config, model: config.model.trim() };
        this.#baseUrl = normalizeBaseUrl(config.baseUrl);
        this.#timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        this.#scrubOutbound = config.scrubOutbound !== false;
        this.#fallback = config.fallback ?? new LocalHeuristicAiProvider();
        this.id = config.id?.trim() || `ai:${config.providerKind}:${this.#config.model}`;
        this.name =
            config.name?.trim() ||
            `${config.providerKind === 'ollama' ? 'Ollama' : 'OpenAI-Compatible'} (${this.#config.model})`;
    }

    async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
        const startedAt = performance.now();
        const scrubbedMessages: AiPromptMessage[] = request.messages.map(m => ({
            role: m.role,
            content: this.#scrubOutbound ? scrubSensitiveText(m.content) : m.content
        }));
        const outboundRequest: AiCompletionRequest = { ...request, messages: scrubbedMessages };

        const endpoint =
            this.#config.providerKind === 'ollama'
                ? `${this.#baseUrl}/api/chat`
                : this.#baseUrl.endsWith('/v1')
                    ? `${this.#baseUrl}/chat/completions`
                    : `${this.#baseUrl}/v1/chat/completions`;

        const payload =
            this.#config.providerKind === 'ollama'
                ? {
                    model: this.#config.model,
                    stream: false,
                    messages: scrubbedMessages.map(m => ({ role: toWireRole(m.role), content: m.content })),
                    ...(request.maxTokens !== undefined ? { options: { num_predict: request.maxTokens } } : {})
                }
                : {
                    model: this.#config.model,
                    messages: scrubbedMessages.map(m => ({ role: toWireRole(m.role), content: m.content })),
                    ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {})
                };

        try {
            const json = await this.#postJson(endpoint, payload);
            const text = extractChatText(this.#config.providerKind, json);
            if (!text) {
                return this.#completeFallback(outboundRequest, 'Empty or invalid completion payload from remote provider', startedAt);
            }
            const safeText = this.#scrubOutbound ? scrubSensitiveText(text) : text;
            const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
            return {
                providerId: this.id,
                advisory: true,
                output: safeText,
                confidence: 0.78,
                citations: outboundRequest.messages.map((_, idx) => `msg:${idx}`),
                generatedAt: Date.now(),
                metadata: {
                    fallbackUsed: false,
                    scrubbedOutbound: this.#scrubOutbound,
                    latencyMs,
                    model: this.#config.model,
                    provenance: [`provider:${this.id}`, `kind:${this.#config.providerKind}`]
                }
            };
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            return this.#completeFallback(outboundRequest, reason, startedAt);
        }
    }

    async embed(text: string): Promise<AiEmbeddingResponse> {
        const startedAt = performance.now();
        const outboundText = this.#scrubOutbound ? scrubSensitiveText(text) : text;
        const embedModel = this.#config.embedModel?.trim() || this.#config.model;

        const endpoint =
            this.#config.providerKind === 'ollama'
                ? `${this.#baseUrl}/api/embeddings`
                : this.#baseUrl.endsWith('/v1')
                    ? `${this.#baseUrl}/embeddings`
                    : `${this.#baseUrl}/v1/embeddings`;

        const payload =
            this.#config.providerKind === 'ollama'
                ? { model: embedModel, prompt: outboundText }
                : { model: embedModel, input: outboundText };

        try {
            const json = await this.#postJson(endpoint, payload);
            const vector = extractEmbedding(this.#config.providerKind, json);
            if (!vector) {
                return this.#embedFallback(outboundText, 'Empty or invalid embedding payload from remote provider', startedAt);
            }
            return {
                providerId: this.id,
                dimensions: vector.length,
                vector,
                metadata: {
                    fallbackUsed: false,
                    scrubbedOutbound: this.#scrubOutbound,
                    latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
                    model: embedModel,
                    provenance: [`provider:${this.id}`, `kind:${this.#config.providerKind}`]
                }
            };
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            return this.#embedFallback(outboundText, reason, startedAt);
        }
    }

    async #postJson(url: string, payload: unknown): Promise<unknown> {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (this.#config.apiKey) {
            headers['Authorization'] = `Bearer ${this.#config.apiKey}`;
        }

        const res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(this.#timeoutMs)
        });

        if (!res.ok) {
            throw new Error(`HTTP ${res.status} from ${this.#config.providerKind} endpoint`);
        }
        return (await res.json()) as unknown;
    }

    async #completeFallback(
        request: AiCompletionRequest,
        reason: string,
        startedAt: number
    ): Promise<AiCompletionResponse> {
        const fb = await this.#fallback.complete(request);
        const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
        return {
            ...fb,
            citations: [...fb.citations, `fallback:${this.id}`],
            metadata: {
                ...fb.metadata,
                fallbackUsed: true,
                fallbackReason: reason,
                originalProviderId: this.id,
                scrubbedOutbound: this.#scrubOutbound,
                latencyMs,
                model: this.#config.model,
                provenance: [
                    ...(fb.metadata?.provenance ?? [`provider:${fb.providerId}`]),
                    `fallback-from:${this.id}`
                ]
            }
        };
    }

    async #embedFallback(text: string, reason: string, startedAt: number): Promise<AiEmbeddingResponse> {
        const fb = await this.#fallback.embed(text);
        return {
            ...fb,
            metadata: {
                ...fb.metadata,
                fallbackUsed: true,
                fallbackReason: reason,
                originalProviderId: this.id,
                scrubbedOutbound: this.#scrubOutbound,
                latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
                model: this.#config.embedModel ?? this.#config.model,
                provenance: [`provider:${fb.providerId}`, `fallback-from:${this.id}`]
            }
        };
    }
}
