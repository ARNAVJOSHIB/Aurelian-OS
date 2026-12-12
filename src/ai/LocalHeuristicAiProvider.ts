// src/ai/LocalHeuristicAiProvider.ts
//
// Deterministic offline-first AI provider implementation (ADR-002, ADR-004).
// Performs extractive summarization and normalized character-trigram/token hashing
// embeddings with zero network calls or runtime dependencies.

import type { AiCompletionRequest, AiCompletionResponse, AiEmbeddingResponse, AiProvider } from './types.ts';

const EMBEDDING_DIMS = 32;

export class LocalHeuristicAiProvider implements AiProvider {
    readonly id = 'ai:local-deterministic';
    readonly name = 'Local Deterministic Heuristic Provider';
    readonly mode = 'local-deterministic' as const;

    async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
        const joined = request.messages
            .map(m => m.content.trim())
            .filter(Boolean)
            .join(' | ');

        const sentences = joined
            .split(/(?<=[.!?|])\s+/)
            .map(s => s.trim())
            .filter(Boolean);

        const summary =
            sentences.length === 0
                ? 'Insufficient context provided for synthesis.'
                : sentences.slice(0, 3).join(' ');

        return {
            providerId: this.id,
            advisory: true,
            output: `[Advisory Local Synthesis · ${request.purpose}] ${summary}`,
            confidence: sentences.length >= 2 ? 0.65 : 0.35,
            citations: request.messages.map((_, idx) => `msg:${idx}`),
            generatedAt: Date.now()
        };
    }

    async embed(text: string): Promise<AiEmbeddingResponse> {
        const vector = new Array<number>(EMBEDDING_DIMS).fill(0);
        const tokens = text
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(Boolean);

        for (const token of tokens) {
            let hash = 2166136261;
            for (let i = 0; i < token.length; i++) {
                hash ^= token.charCodeAt(i);
                hash = Math.imul(hash, 16777619);
            }
            const bucket = Math.abs(hash) % EMBEDDING_DIMS;
            vector[bucket] = (vector[bucket] ?? 0) + 1;
        }

        const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
        const normalized = norm > 0 ? vector.map(v => Math.round((v / norm) * 10000) / 10000) : vector;

        return {
            providerId: this.id,
            dimensions: EMBEDDING_DIMS,
            vector: normalized
        };
    }
}
