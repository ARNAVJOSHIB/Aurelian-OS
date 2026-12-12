// src/services/StorageService.ts
// Platform Storage Service registered with Kernel ServiceRegistry (RFC-003 §4.3, SDD-005).

import type { PlatformService } from '../kernel/interfaces/index.ts';
import { InMemoryRepository } from '../storage/InMemoryRepository.ts';
import type { IRepository } from '../storage/IRepository.ts';
import { KnowledgeSearchIndex } from '../storage/sqlite/KnowledgeSearchIndex.ts';
import { SqliteDatabaseManager } from '../storage/sqlite/SqliteDatabaseManager.ts';
import { SqliteRepository } from '../storage/sqlite/SqliteRepository.ts';
import type { EntityTableName } from '../storage/sqlite/migrations.ts';
import { BackupService } from '../storage/security/BackupService.ts';

export class StorageService implements PlatformService {
    readonly id = 'service:storage';
    readonly name = 'Platform Storage Service';
    readonly version = '1.0.0';
    readonly dependencies = [] as const;

    readonly #dbPath: string | null;
    #manager: SqliteDatabaseManager | null = null;
    #knowledgeIndex: KnowledgeSearchIndex | null = null;
    readonly #backup = new BackupService();
    readonly #memoryCollections = new Map<string, InMemoryRepository<{ id: string }>>();

    constructor(dbPath: string | null = ':memory:') {
        this.#dbPath = dbPath;
        if (this.#dbPath !== null) {
            this.#knowledgeIndex = new KnowledgeSearchIndex(() => this.requireManager());
        }
    }

    get mode(): 'sqlite' | 'memory' {
        return this.#dbPath === null ? 'memory' : 'sqlite';
    }

    get manager(): SqliteDatabaseManager | null {
        return this.#manager;
    }

    get knowledgeIndex(): KnowledgeSearchIndex | null {
        return this.#knowledgeIndex;
    }

    get backup(): BackupService {
        return this.#backup;
    }

    requireManager(): SqliteDatabaseManager {
        if (this.#manager === null || !this.#manager.isOpen) {
            throw new Error('StorageService SQLite manager is not initialized or has been closed.');
        }
        return this.#manager;
    }

    async initialize(): Promise<void> {
        if (this.#dbPath !== null && (this.#manager === null || !this.#manager.isOpen)) {
            this.#manager = new SqliteDatabaseManager(this.#dbPath);
            this.#manager.migrate();
            if (!this.#manager.checkIntegrity()) {
                throw new Error('SQLite integrity check failed during StorageService initialization.');
            }
        }
    }

    async start(): Promise<void> {}
    async stop(): Promise<void> {}

    async dispose(): Promise<void> {
        if (this.#manager !== null) {
            this.#manager.close();
            this.#manager = null;
        }
    }

    createRepository<T extends { id: string }>(table: EntityTableName): IRepository<T> {
        if (this.#dbPath !== null) {
            return new SqliteRepository<T>(() => this.requireManager(), table);
        }
        return new InMemoryRepository<T>();
    }

    collection<T extends { id: string }>(name: string): SqliteRepository<T> | InMemoryRepository<T> {
        if (this.#dbPath !== null) {
            return new SqliteRepository<T>(() => this.requireManager(), 'domain_records', {
                collection: name
            });
        }
        let repo = this.#memoryCollections.get(name);
        if (!repo) {
            repo = new InMemoryRepository<{ id: string }>();
            this.#memoryCollections.set(name, repo);
        }
        return repo as unknown as InMemoryRepository<T>;
    }
}
