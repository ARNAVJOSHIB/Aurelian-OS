// src/engines/knowledge/KnowledgeEngine.ts
// Knowledge Engine & Knowledge Graph + SearchIndex port (RFC-009 §7, MSS §16).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult, QueryResult } from '../../kernel/interfaces/index.ts';
import type { SearchIndex } from '../../storage/IRepository.ts';
import {
    AddKnowledgeItemCommand,
    GetKnowledgeGraphQuery,
    GetKnowledgeItemQuery,
    KNOWLEDGE_KINDS,
    KNOWLEDGE_RELATIONS,
    KnowledgeEvents,
    LinkKnowledgeCommand,
    SearchKnowledgeQuery,
    UpdateKnowledgeItemCommand
} from './types.ts';
import type { KnowledgeItem, KnowledgeKind, KnowledgeLifecycle, KnowledgeLink, KnowledgeStores } from './types.ts';

const LIFECYCLES: readonly KnowledgeLifecycle[] = [
    'Draft', 'Review', 'Approved', 'Active', 'Deprecated', 'Archived'
];

function scoreInMemoryBm25(item: KnowledgeItem, terms: readonly string[]): number {
    const title = item.title.toLowerCase();
    const content = item.content.toLowerCase();
    const tags = item.tags.join(' ').toLowerCase();
    return terms.reduce((score, term) =>
        score + (title.includes(term) ? 3.0 : 0) + (tags.includes(term) ? 2.2 : 0) + (content.includes(term) ? 1.0 : 0),
        0
    );
}

export class KnowledgeEngine extends BaseEngine {
    readonly #items;
    readonly #links;
    readonly #searchIndex?: SearchIndex;

    constructor(stores: Partial<KnowledgeStores> = {}) {
        super('engine:knowledge', 'Knowledge Engine', '1.0.0');
        this.#items = this.ensureRepo(stores.items);
        this.#links = this.ensureRepo(stores.links);
        this.#searchIndex = stores.searchIndex;

        this.handleCommand(AddKnowledgeItemCommand, (cmd, raw) => this.#addItem(cmd, raw));
        this.handleCommand(UpdateKnowledgeItemCommand, (cmd, raw) => this.#updateItem(cmd, raw));
        this.handleCommand(LinkKnowledgeCommand, (cmd, raw) => this.#linkItems(cmd, raw));

        this.handleQuery(SearchKnowledgeQuery, (_q, raw) => this.#search(raw));
        this.handleQuery(GetKnowledgeGraphQuery, (_q, raw) => this.#getGraph(raw));
        this.handleQuery(GetKnowledgeItemQuery, async (_q, raw) => {
            const id = this.reqStr(raw, 'id');
            const found = await this.#items.getById(id);
            return found ? this.qOk(found) : this.qFail(`KnowledgeItem "${id}" not found.`);
        });
    }

    async #addItem(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const title = this.reqStr(raw, 'title');
        const content = this.reqStr(raw, 'content');
        const kind = this.oneOf(raw['kind'], KNOWLEDGE_KINDS, 'knowledge kind', 'note');
        const sourceId = this.optStr(raw, 'sourceId');
        const now = Date.now();

        const item: KnowledgeItem = {
            id: `knw-${randomUUID()}`,
            title,
            kind,
            content,
            tags: this.trimTags(raw['tags']),
            confidence: this.clamp01(raw['confidence'], 0.75),
            lifecycleStatus: 'Active',
            createdAt: now,
            updatedAt: now,
            version: 1,
            ...(sourceId ? { sourceId } : {})
        };

        await this.#items.save(item);
        this.#searchIndex?.upsert(item);

        return this.ok(
            [
                this.makeEvent(
                    KnowledgeEvents.KnowledgeItemCreated,
                    { itemId: item.id, title: item.title, kind: item.kind, version: item.version },
                    command.metadata.correlationId,
                    now
                )
            ],
            item
        );
    }

    async #updateItem(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const id = this.reqStr(raw, 'id');
        const existing = await this.#items.getById(id);
        if (!existing) return this.fail(`KnowledgeItem "${id}" not found.`);

        const lifecycleStatus =
            raw['lifecycleStatus'] !== undefined
                ? this.oneOf(raw['lifecycleStatus'], LIFECYCLES, 'lifecycleStatus')
                : existing.lifecycleStatus;

        const now = Date.now();
        const updated: KnowledgeItem = {
            ...existing,
            title: this.optStr(raw, 'title') ?? existing.title,
            content: this.optStr(raw, 'content') ?? existing.content,
            tags: Array.isArray(raw['tags']) ? this.trimTags(raw['tags']) : existing.tags,
            confidence: this.clamp01(raw['confidence'], existing.confidence),
            lifecycleStatus,
            updatedAt: now,
            version: existing.version + 1
        };

        await this.#items.save(updated);
        this.#searchIndex?.upsert(updated);

        return this.ok(
            [
                this.makeEvent(
                    KnowledgeEvents.KnowledgeItemUpdated,
                    { itemId: updated.id, version: updated.version, lifecycleStatus: updated.lifecycleStatus },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #linkItems(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const fromId = this.reqStr(raw, 'fromId');
        const toId = this.reqStr(raw, 'toId');
        if (fromId === toId) return this.fail('Self-referential knowledge links are prohibited.');

        const relation = this.oneOf(raw['relation'], KNOWLEDGE_RELATIONS, 'relation');
        const [fromItem, toItem] = await Promise.all([this.#items.getById(fromId), this.#items.getById(toId)]);
        if (!fromItem || !toItem) return this.fail('Both fromId and toId must reference existing KnowledgeItems.');

        const now = Date.now();
        const link: KnowledgeLink = {
            id: `lnk-${randomUUID()}`,
            fromId,
            toId,
            relation,
            rationale: this.optStr(raw, 'rationale') ?? `${fromItem.title} ${relation} ${toItem.title}`,
            strength: this.clamp01(raw['strength'], 0.8),
            createdAt: now
        };
        await this.#links.save(link);

        return this.ok(
            [
                this.makeEvent(
                    KnowledgeEvents.KnowledgeLinked,
                    { linkId: link.id, fromId, toId, relation },
                    command.metadata.correlationId,
                    now
                )
            ],
            link
        );
    }

    async #search(raw: Record<string, unknown>): Promise<QueryResult> {
        const text = typeof raw['query'] === 'string' ? raw['query'].trim() : '';
        const kindFilter = raw['kind'] as KnowledgeKind | undefined;
        const limit =
            typeof raw['limit'] === 'number' && Number.isFinite(raw['limit']) && raw['limit'] > 0
                ? Math.min(100, Math.floor(raw['limit']))
                : 20;

        if (this.#searchIndex !== undefined && text.length > 0) {
            const hits = this.#searchIndex.search(text, limit * 2);
            const matched: KnowledgeItem[] = [];
            for (const hit of hits) {
                const item = await this.#items.getById(hit.id);
                if (item && (!kindFilter || item.kind === kindFilter)) {
                    matched.push(item);
                    if (matched.length >= limit) break;
                }
            }
            return this.qOk({ items: matched, backend: 'sqlite-fts5' });
        }

        // shortcut: full-collection scan when FTS5 index is absent, upgrade to inverted index above ~10k items.
        const all = await this.#items.getAll();
        const filtered = kindFilter ? all.filter(i => i.kind === kindFilter) : all;

        if (text.length === 0) {
            return this.qOk({
                items: filtered.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit),
                backend: this.#searchIndex ? 'sqlite-fts5' : 'in-memory-bm25'
            });
        }

        const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
        const ranked = filtered
            .map(item => ({ item, score: scoreInMemoryBm25(item, terms) }))
            .filter(x => x.score > 0)
            .sort((a, b) => (b.score !== a.score ? b.score - a.score : b.item.updatedAt - a.item.updatedAt))
            .slice(0, limit)
            .map(x => x.item);

        return this.qOk({ items: ranked, backend: 'in-memory-bm25' });
    }

    async #getGraph(raw: Record<string, unknown>): Promise<QueryResult> {
        const rootId = this.optStr(raw, 'rootId');
        const depth =
            typeof raw['depth'] === 'number' && Number.isInteger(raw['depth']) && raw['depth'] >= 1
                ? Math.min(5, raw['depth'])
                : 2;

        const [allItems, allLinks] = await Promise.all([this.#items.getAll(), this.#links.getAll()]);
        if (!rootId) return this.qOk({ nodes: allItems, edges: allLinks });

        const visited = new Set<string>([rootId]);
        let frontier = new Set<string>([rootId]);

        for (let d = 0; d < depth && frontier.size > 0; d++) {
            const next = new Set<string>();
            for (const link of allLinks) {
                if (frontier.has(link.fromId) && !visited.has(link.toId)) {
                    visited.add(link.toId);
                    next.add(link.toId);
                }
                if (frontier.has(link.toId) && !visited.has(link.fromId)) {
                    visited.add(link.fromId);
                    next.add(link.fromId);
                }
            }
            frontier = next;
        }

        return this.qOk({
            nodes: allItems.filter(i => visited.has(i.id)),
            edges: allLinks.filter(l => visited.has(l.fromId) && visited.has(l.toId))
        });
    }
}
