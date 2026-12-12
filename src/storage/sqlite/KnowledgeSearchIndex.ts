// src/storage/sqlite/KnowledgeSearchIndex.ts
// Zero-dependency SQLite FTS5 full-text search index with BM25 ranking (MSS §16, ARCH-001).

import type { DatabaseSync } from 'node:sqlite';
import type { IndexedKnowledgeEntry, SearchHit, SearchIndex } from '../IRepository.ts';
import type { SqliteDatabaseManager } from './SqliteDatabaseManager.ts';

export type { IndexedKnowledgeEntry, SearchHit, SearchIndex } from '../IRepository.ts';

export function upsertKnowledgeFts(db: DatabaseSync, entry: IndexedKnowledgeEntry): void {
    db.prepare('DELETE FROM knowledge_fts WHERE item_id = ?').run(entry.id);
    db.prepare('INSERT INTO knowledge_fts (item_id, title, content, tags) VALUES (?, ?, ?, ?)')
        .run(entry.id, entry.title, entry.content, entry.tags.join(' '));
}

function sanitizeFtsQuery(query: string): string {
    const tokens = query
        .trim()
        .split(/\s+/)
        .map(t => t.replace(/["'*^(){}:-]/g, '').trim())
        .filter(Boolean);
    return tokens.length === 0 ? '' : tokens.map(t => `"${t}"*`).join(' OR ');
}

export class KnowledgeSearchIndex implements SearchIndex {
    readonly #getManager: () => SqliteDatabaseManager;

    constructor(manager: SqliteDatabaseManager | (() => SqliteDatabaseManager)) {
        this.#getManager = typeof manager === 'function' ? manager : () => manager;
    }

    get #manager(): SqliteDatabaseManager {
        return this.#getManager();
    }

    upsert(entry: IndexedKnowledgeEntry): void {
        this.#manager.transaction(() => upsertKnowledgeFts(this.#manager.db, entry));
    }

    remove(id: string): void {
        this.#manager.db.prepare('DELETE FROM knowledge_fts WHERE item_id = ?').run(id);
    }

    search(query: string, limit = 20): SearchHit[] {
        const matchExpr = sanitizeFtsQuery(query);
        if (matchExpr.length === 0) return [];

        const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
        const rows = this.#manager.db
            .prepare(
                `SELECT item_id, title, bm25(knowledge_fts) AS rank
                 FROM knowledge_fts
                 WHERE knowledge_fts MATCH ?
                 ORDER BY rank ASC
                 LIMIT ?`
            )
            .all(matchExpr, safeLimit) as Array<{ item_id: string; title: string; rank: number }>;

        return rows.map(r => ({ id: r.item_id, title: r.title, rank: r.rank }));
    }
}
