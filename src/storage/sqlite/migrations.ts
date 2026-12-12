// src/storage/sqlite/migrations.ts
// Sequential SQLite schema migrations derived from ONT-001, ARCH-001, and SDD-005.

export interface SqliteMigration {
    readonly id: number;
    readonly name: string;
    readonly sql: string;
}

export const ENTITY_TABLES = [
    'agency_observations',
    'agency_assessments',
    'agency_constraints',
    'agency_interventions',
    'decisions',
    'attention_sessions',
    'attention_budgets',
    'context_records',
    'missions',
    'projects',
    'tasks',
    'reflections',
    'knowledge_items',
    'knowledge_links'
] as const;

export type EntityTableName = (typeof ENTITY_TABLES)[number];

const entityTableSql = (table: EntityTableName): string => `
CREATE TABLE IF NOT EXISTS ${table} (
    id TEXT PRIMARY KEY NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_${table}_updated_at ON ${table} (updated_at DESC);
`;

export const CORE_MIGRATIONS: readonly SqliteMigration[] = [
    {
        id: 1,
        name: '001_initial_schema',
        sql: [
            `CREATE TABLE IF NOT EXISTS _migrations (
                id INTEGER PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                applied_at INTEGER NOT NULL
            );`,
            `CREATE TABLE IF NOT EXISTS _sync_changelog (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                table_name TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                op TEXT NOT NULL CHECK (op IN ('upsert', 'delete')),
                version INTEGER NOT NULL,
                payload_hash TEXT NOT NULL,
                timestamp INTEGER NOT NULL
            );`,
            `CREATE INDEX IF NOT EXISTS idx_sync_changelog_entity ON _sync_changelog (table_name, entity_id);`,
            ...ENTITY_TABLES.map(entityTableSql),
            `CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
                item_id UNINDEXED,
                title,
                content,
                tags
            );`
        ].join('\n')
    },
    {
        id: 2,
        name: '002_platform_v2',
        sql: [
            `CREATE TABLE IF NOT EXISTS domain_records (
                collection TEXT NOT NULL,
                id TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                schema_version INTEGER NOT NULL DEFAULT 1,
                deleted_at INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                payload TEXT NOT NULL,
                PRIMARY KEY (collection, id)
            );`,
            `CREATE INDEX IF NOT EXISTS idx_domain_records_collection ON domain_records (collection, deleted_at, updated_at DESC);`,
            `ALTER TABLE _sync_changelog ADD COLUMN device_id TEXT;`,
            `ALTER TABLE _sync_changelog ADD COLUMN hlc TEXT;`,
            `ALTER TABLE _sync_changelog ADD COLUMN delta_payload TEXT;`,
            `ALTER TABLE _sync_changelog ADD COLUMN deleted_at INTEGER;`,
            `CREATE TABLE IF NOT EXISTS audit_log (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp INTEGER NOT NULL,
                actor TEXT NOT NULL,
                action TEXT NOT NULL,
                resource TEXT NOT NULL,
                outcome TEXT NOT NULL,
                prev_hash TEXT NOT NULL,
                entry_hash TEXT NOT NULL,
                details TEXT
            );`,
            `CREATE TABLE IF NOT EXISTS sync_outbox (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                collection TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                op TEXT NOT NULL,
                hlc TEXT NOT NULL,
                payload TEXT,
                synced INTEGER NOT NULL DEFAULT 0
            );`,
            `CREATE TABLE IF NOT EXISTS sync_conflicts (
                id TEXT PRIMARY KEY,
                collection TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                local_hlc TEXT NOT NULL,
                remote_hlc TEXT NOT NULL,
                local_payload TEXT NOT NULL,
                remote_payload TEXT NOT NULL,
                status TEXT NOT NULL,
                resolved_at INTEGER
            );`
        ].join('\n')
    }
] as const;
