// src/services/MemoryService.ts
//
// Platform Episodic Memory Service (ARCH-000 §6.4, RFC-010 §3).
// Provides deterministic episodic remember/recall/recent/summarizeWindow over IRepository.

import { randomUUID } from 'node:crypto';
import type { PlatformService, ServiceId } from '../kernel/interfaces/index.ts';
import type { PromptContextSection } from '../ai/PromptAssembler.ts';
import type { EpistemicLabel } from '../ai/PromptAssembler.ts';
import { scrubSensitiveText } from '../ai/safety.ts';
import { InMemoryRepository } from '../storage/InMemoryRepository.ts';
import type { IRepository } from '../storage/IRepository.ts';
import type { StorageService } from './StorageService.ts';

export interface EpisodicMemoryInput {
    id?: string;
    source: string;
    kind: string;
    summary: string;
    content?: string;
    tags?: readonly string[];
    label?: EpistemicLabel;
    timestamp?: number;
    metadata?: Record<string, unknown>;
}

export interface EpisodicMemoryEntry {
    id: string;
    source: string;
    kind: string;
    summary: string;
    content: string;
    tags: string[];
    label: EpistemicLabel;
    timestamp: number;
    metadata?: Record<string, unknown>;
}

const isStorageService = (value: unknown): value is StorageService =>
    value !== null && typeof value === 'object' && typeof (value as StorageService).collection === 'function';

function tokenize(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s_-]/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
}

export class MemoryService implements PlatformService {
    readonly id = 'service:memory';
    readonly name = 'Platform Memory Service';
    readonly version = '1.0.0';
    readonly dependencies: readonly ServiceId[];

    readonly #storage?: StorageService;
    readonly #collectionName: string;
    #repo?: IRepository<EpisodicMemoryEntry>;

    constructor(
        backing?: StorageService | IRepository<EpisodicMemoryEntry>,
        options: { collectionName?: string } = {}
    ) {
        this.#collectionName = options.collectionName?.trim() || 'episodic_memory';
        if (isStorageService(backing)) {
            this.#storage = backing;
            this.dependencies = ['service:storage'];
        } else {
            this.#repo = backing ?? new InMemoryRepository<EpisodicMemoryEntry>();
            this.dependencies = [];
        }
    }

    async initialize(): Promise<void> {
        if (!this.#repo && this.#storage) {
            this.#repo = this.#storage.collection<EpisodicMemoryEntry>(this.#collectionName);
        }
    }

    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    #getRepo(): IRepository<EpisodicMemoryEntry> {
        if (!this.#repo) {
            this.#repo = this.#storage
                ? this.#storage.collection<EpisodicMemoryEntry>(this.#collectionName)
                : new InMemoryRepository<EpisodicMemoryEntry>();
        }
        return this.#repo;
    }

    async remember(input: EpisodicMemoryInput): Promise<EpisodicMemoryEntry> {
        const source = input.source.trim();
        const kind = input.kind.trim();
        const summary = scrubSensitiveText(input.summary.trim());
        if (!source || !kind || !summary) {
            throw new Error('MemoryService.remember requires non-empty source, kind, and summary.');
        }

        const entry: EpisodicMemoryEntry = {
            id: input.id?.trim() || `mem-${randomUUID()}`,
            source,
            kind,
            summary,
            content: scrubSensitiveText((input.content ?? input.summary).trim()),
            tags: (input.tags ?? []).map(t => t.trim()).filter(Boolean),
            label: input.label ?? 'Observed',
            timestamp: input.timestamp ?? Date.now(),
            ...(input.metadata ? { metadata: structuredClone(input.metadata) } : {})
        };

        await this.#getRepo().save(entry);
        return structuredClone(entry);
    }

    async recent(limit = 10): Promise<EpisodicMemoryEntry[]> {
        const bounded = Math.max(0, Math.floor(limit));
        if (bounded === 0) return [];
        const all = await this.#getRepo().getAll();
        all.sort((a, b) => b.timestamp - a.timestamp);
        return all.slice(0, bounded);
    }

    async recall(queryText: string, limit = 10): Promise<EpisodicMemoryEntry[]> {
        const bounded = Math.max(0, Math.floor(limit));
        if (bounded === 0) return [];

        const terms = tokenize(queryText);
        if (terms.length === 0) return this.recent(bounded);

        const all = await this.#getRepo().getAll();
        const scored: Array<{ entry: EpisodicMemoryEntry; score: number }> = [];

        for (const entry of all) {
            const summary = entry.summary.toLowerCase();
            const content = entry.content.toLowerCase();
            const tags = entry.tags.join(' ').toLowerCase();
            const meta = `${entry.kind} ${entry.source}`.toLowerCase();

            let score = 0;
            for (const term of terms) {
                if (summary.includes(term)) score += 3;
                if (tags.includes(term)) score += 2.5;
                if (content.includes(term)) score += 1.5;
                if (meta.includes(term)) score += 1;
            }
            if (score > 0) scored.push({ entry, score });
        }

        scored.sort((a, b) => b.score - a.score || b.entry.timestamp - a.entry.timestamp);
        return scored.slice(0, bounded).map(item => item.entry);
    }

    async summarizeWindow(limit = 10): Promise<string> {
        const entries = await this.recent(limit);
        if (entries.length === 0) return 'No episodic memories recorded.';
        return entries.map(e => `[${e.label}] (${e.source}/${e.kind}) ${e.summary}`).join('\n');
    }

    toContextSections(entries: readonly EpisodicMemoryEntry[]): PromptContextSection[] {
        return entries.map(e => ({
            id: e.id,
            label: e.label,
            source: `memory:${e.source}`,
            content: e.content !== e.summary ? `${e.summary} — ${e.content}` : e.summary
        }));
    }
}
