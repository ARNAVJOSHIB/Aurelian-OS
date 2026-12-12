// src/cli/aurelian.ts
//
// Phase 15 Zero-Dependency CLI for AURELIAN OS (RFC-010 §8, ADR-004).
// Supports: init, start, status, dispatch, query, backup, restore, sync, plugin list, doctor, eval, --help.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { LocalHeuristicAiProvider } from '../ai/LocalHeuristicAiProvider.ts';
import { AurelianKernel } from '../kernel/core/AurelianKernel.ts';
import { detectHostCapabilities } from '../platform/desktop.ts';
import { PluginManager } from '../plugins/PluginPlatform.ts';
import { AuditLog } from '../security/AuditLog.ts';
import { AuthManager } from '../security/AuthManager.ts';
import { BackupService } from '../storage/security/BackupService.ts';
import type { DatabaseBackupSnapshot } from '../storage/security/BackupService.ts';
import type { EncryptedEnvelope } from '../storage/security/CryptoVault.ts';
import { SqliteDatabaseManager } from '../storage/sqlite/SqliteDatabaseManager.ts';
import { StorageService } from '../services/StorageService.ts';
import { SyncService } from '../sync/SyncService.ts';
import type { ConflictPolicy, ConflictWinner } from '../sync/SyncService.ts';

export interface CliIo {
    stdout?: (line: string) => void;
    stderr?: (line: string) => void;
    cwd?: string;
}

interface ParsedCliArgs {
    positionals: string[];
    flags: Map<string, string | true>;
}

const BOOLEAN_FLAGS = new Set(['help', 'h', 'json']);

function parseArgs(argv: readonly string[]): ParsedCliArgs {
    const positionals: string[] = [];
    const flags = new Map<string, string | true>();

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i]!;
        if (arg === '-h') {
            flags.set('help', true);
            continue;
        }
        if (arg.startsWith('--')) {
            const raw = arg.slice(2);
            const eq = raw.indexOf('=');
            if (eq !== -1) {
                flags.set(raw.slice(0, eq), raw.slice(eq + 1));
                continue;
            }
            if (BOOLEAN_FLAGS.has(raw)) {
                flags.set(raw, true);
                continue;
            }
            const next = argv[i + 1];
            if (next !== undefined && !next.startsWith('-')) {
                flags.set(raw, next);
                i += 1;
            } else {
                flags.set(raw, true);
            }
            continue;
        }
        positionals.push(arg);
    }

    return { positionals, flags };
}

function getStringFlag(flags: Map<string, string | true>, name: string): string | undefined {
    const val = flags.get(name);
    return typeof val === 'string' && val.length > 0 ? val : undefined;
}

function resolveDbPath(flags: Map<string, string | true>, cwd: string): string {
    const explicit = getStringFlag(flags, 'db') ?? process.env['AURELIAN_DB'];
    if (!explicit) return resolve(cwd, '.aurelian', 'aurelian.db');
    return explicit === ':memory:' ? ':memory:' : resolve(cwd, explicit);
}

function resolveDeviceId(flags: Map<string, string | true>, dbPath: string): string {
    const explicit = getStringFlag(flags, 'device');
    if (explicit) return explicit;
    if (dbPath !== ':memory:') {
        const cfgPath = resolve(dirname(dbPath), 'config.json');
        if (existsSync(cfgPath)) {
            try {
                const parsed = JSON.parse(readFileSync(cfgPath, 'utf8')) as { deviceId?: string };
                if (typeof parsed.deviceId === 'string' && parsed.deviceId.trim()) {
                    return parsed.deviceId.trim();
                }
            } catch {
                // Ignore malformed config and fall back to default.
            }
        }
    }
    return 'local-device';
}

function helpText(): string {
    return [
        'AURELIAN OS CLI',
        '',
        'Usage: aurelian <command> [options]',
        '',
        'Commands:',
        '  init [--db <path>] [--passphrase <secret>] [--device <id>]   Initialize local SQLite vault & config',
        '  start [--db <path>] [--port <port>]                          Start local HTTP runtime host',
        '  status [--db <path>]                                         Show kernel health & metrics snapshot',
        '  dispatch <type> [jsonPayload] [--db <path>]                  Dispatch a Kernel command',
        '  query <type> [jsonPayload] [--db <path>]                     Execute a Kernel query',
        '  backup <outPath> [--db <path>] [--passphrase <secret>]       Export plaintext or AES-256-GCM backup',
        '  restore <inPath> [--db <path>] [--passphrase <secret>]       Restore plaintext or encrypted backup',
        '  sync [status|export|conflicts|resolve <id> <winner>]         Inspect or manage local sync state',
        '  plugin list                                                  List loaded & catalog plugins',
        '  doctor [--db <path>]                                         Verify host, SQLite integrity & audit chain',
        '  eval                                                         Run local AI safety & determinism checks',
        '  --help                                                       Show this help message'
    ].join('\n');
}

interface DynamicRuntime {
    kernel: AurelianKernel;
    storageService: StorageService;
    boot(): Promise<void>;
    shutdown(): Promise<void>;
    dispatchIntent(type: string, payload?: unknown, options?: { source?: string }): Promise<{
        success: boolean;
        output?: unknown;
        error?: Error;
    }>;
    query(type: string, payload?: unknown, source?: string): Promise<{
        success: boolean;
        output?: unknown;
        error?: Error;
    }>;
    disposeListeners?: () => void;
}

async function createRuntimeOrFallback(dbPath: string | null): Promise<DynamicRuntime> {
    try {
        const modPath = '../interaction/AurelianRuntime.ts';
        const mod = (await import(modPath)) as {
            AurelianRuntime?: new (opts: { dbPath?: string | null }) => DynamicRuntime;
        };
        if (typeof mod.AurelianRuntime === 'function') {
            return new mod.AurelianRuntime({ dbPath });
        }
    } catch {
        // Fallback when runtime module is unavailable before full integration.
    }

    const kernel = new AurelianKernel();
    const storageService = new StorageService(dbPath);
    kernel.services.register(storageService);
    return {
        kernel,
        storageService,
        boot: () => kernel.boot(),
        shutdown: () => kernel.shutdown(),
        dispatchIntent: async (type, payload = {}, options = {}) =>
            kernel.commandBus.dispatch({
                id: `cmd-cli-${Date.now()}`,
                type,
                payload,
                metadata: {
                    correlationId: `corr-cli-${Date.now()}`,
                    source: options.source ?? 'cli',
                    createdAt: Date.now()
                }
            }),
        query: async (type, payload = {}, source = 'cli') =>
            kernel.queryBus.execute({
                id: `qry-cli-${Date.now()}`,
                type,
                payload,
                metadata: {
                    correlationId: `corr-cli-${Date.now()}`,
                    source,
                    createdAt: Date.now()
                }
            })
    };
}

function parseJsonObject(raw: string | undefined): Record<string, unknown> {
    if (raw === undefined) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new TypeError('Payload JSON must be a plain object.');
    }
    return parsed as Record<string, unknown>;
}

export async function runCli(argv: readonly string[], io: CliIo = {}): Promise<number> {
    const out = io.stdout ?? (line => console.log(line));
    const err = io.stderr ?? (line => console.error(line));
    const cwd = io.cwd ?? process.cwd();

    const { positionals, flags } = parseArgs(argv);
    const cmd = positionals[0];

    if (!cmd || cmd === 'help' || flags.has('help')) {
        out(helpText());
        return 0;
    }

    const dbPath = resolveDbPath(flags, cwd);
    const passphrase = getStringFlag(flags, 'passphrase');

    try {
        switch (cmd) {
            case 'init': {
                const db = new SqliteDatabaseManager(dbPath);
                try {
                    const applied = db.migrate();
                    if (!db.checkIntegrity()) {
                        err('SQLite integrity check failed during initialization.');
                        return 1;
                    }
                    const audit = new AuditLog(db);
                    const deviceId = resolveDeviceId(flags, dbPath);

                    let identityInitialized = false;
                    if (passphrase !== undefined) {
                        const auth = new AuthManager({
                            identityRepo: db.collection('auth_identity'),
                            auditLog: audit
                        });
                        await auth.enroll(passphrase);
                        identityInitialized = true;
                    }

                    if (dbPath !== ':memory:') {
                        const cfgPath = resolve(dirname(dbPath), 'config.json');
                        mkdirSync(dirname(cfgPath), { recursive: true });
                        if (!existsSync(cfgPath)) {
                            writeFileSync(
                                cfgPath,
                                JSON.stringify({ dbPath, deviceId, initializedAt: Date.now() }, null, 2) + '\n',
                                'utf8'
                            );
                        }
                    }

                    audit.record({
                        actor: 'cli',
                        action: 'cli:init',
                        resource: dbPath,
                        outcome: 'success',
                        details: { migrationsApplied: applied.length, identityInitialized, deviceId }
                    });

                    out(
                        JSON.stringify(
                            {
                                ok: true,
                                dbPath,
                                deviceId,
                                migrationsApplied: applied.map(m => m.name),
                                identityInitialized
                            },
                            null,
                            2
                        )
                    );
                    return 0;
                } finally {
                    db.close();
                }
            }

            case 'doctor': {
                const caps = detectHostCapabilities();
                let dbReport: Record<string, unknown> = { exists: false, status: 'not-initialized' };
                let healthy = caps.supportsNodeNativeRuntime && caps.supportsNodeSqlite;

                if (dbPath !== ':memory:' && existsSync(dbPath)) {
                    const db = new SqliteDatabaseManager(dbPath);
                    try {
                        db.migrate();
                        const integrityOk = db.checkIntegrity();
                        const auditRes = new AuditLog(db).verifyChain();
                        const sync = new SyncService({ deviceId: resolveDeviceId(flags, dbPath), db });
                        const pendingConflicts = sync.listConflicts('pending').length;
                        healthy = healthy && integrityOk && auditRes.valid;
                        dbReport = {
                            exists: true,
                            path: dbPath,
                            integrityOk,
                            auditChainValid: auditRes.valid,
                            auditEntries: auditRes.count,
                            pendingConflicts
                        };
                    } finally {
                        db.close();
                    }
                }

                out(JSON.stringify({ ok: healthy, host: caps, database: dbReport }, null, 2));
                return healthy ? 0 : 1;
            }

            case 'eval': {
                const here = dirname(fileURLToPath(import.meta.url));
                const evalCandidate = resolve(here, '..', 'ai', 'eval.ts');
                if (existsSync(evalCandidate)) {
                    const evalPath = '../ai/eval.ts';
                    const mod = (await import(evalPath)) as {
                        runDefaultEvaluation?: () => Promise<unknown> | unknown;
                    };
                    if (typeof mod.runDefaultEvaluation === 'function') {
                        const result = await mod.runDefaultEvaluation();
                        out(JSON.stringify({ ok: true, source: 'ai/eval', result }, null, 2));
                        return 0;
                    }
                }

                const provider = new LocalHeuristicAiProvider();
                const completion = await provider.complete({
                    purpose: 'cli:eval',
                    messages: [
                        { role: 'system', content: 'Advisory check only.' },
                        { role: 'user', content: 'Verify deterministic local synthesis and vector output.' }
                    ]
                });
                const embedding = await provider.embed('agency sovereignty local-first');
                const ok =
                    completion.advisory === true &&
                    completion.output.length > 0 &&
                    embedding.dimensions === 32 &&
                    embedding.vector.length === 32;

                out(
                    JSON.stringify(
                        {
                            ok,
                            source: 'local-heuristic-check',
                            providerId: completion.providerId,
                            advisory: completion.advisory,
                            confidence: completion.confidence,
                            embeddingDimensions: embedding.dimensions
                        },
                        null,
                        2
                    )
                );
                return ok ? 0 : 1;
            }

            case 'backup': {
                const target = positionals[1] ?? getStringFlag(flags, 'out');
                if (!target) {
                    err('Usage: aurelian backup <outPath> [--db <path>] [--passphrase <secret>]');
                    return 1;
                }
                if (dbPath !== ':memory:' && !existsSync(dbPath)) {
                    err(`Database not found at "${dbPath}". Run "aurelian init" first.`);
                    return 1;
                }

                const outPath = resolve(cwd, target);
                const db = new SqliteDatabaseManager(dbPath);
                try {
                    db.migrate();
                    const svc = new BackupService();
                    const payload =
                        passphrase !== undefined
                            ? svc.exportEncrypted(db, passphrase)
                            : svc.exportSnapshot(db);
                    mkdirSync(dirname(outPath), { recursive: true });
                    writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
                    out(
                        JSON.stringify(
                            {
                                ok: true,
                                outPath,
                                encrypted: passphrase !== undefined
                            },
                            null,
                            2
                        )
                    );
                    return 0;
                } finally {
                    db.close();
                }
            }

            case 'restore': {
                const source = positionals[1] ?? getStringFlag(flags, 'in');
                if (!source) {
                    err('Usage: aurelian restore <inPath> [--db <path>] [--passphrase <secret>]');
                    return 1;
                }
                const inPath = resolve(cwd, source);
                if (!existsSync(inPath)) {
                    err(`Backup file not found at "${inPath}".`);
                    return 1;
                }

                const parsed = JSON.parse(readFileSync(inPath, 'utf8')) as
                    | DatabaseBackupSnapshot
                    | EncryptedEnvelope;
                const db = new SqliteDatabaseManager(dbPath);
                try {
                    db.migrate();
                    const svc = new BackupService();
                    const isEncrypted =
                        (parsed as EncryptedEnvelope).format === 'aurelian-aes-256-gcm-v1';
                    if (isEncrypted) {
                        if (passphrase === undefined) {
                            err('Encrypted backup requires --passphrase <secret>.');
                            return 1;
                        }
                        const snap = svc.restoreEncrypted(db, parsed as EncryptedEnvelope, passphrase);
                        out(
                            JSON.stringify(
                                { ok: true, dbPath, encrypted: true, exportedAt: snap.exportedAt },
                                null,
                                2
                            )
                        );
                    } else {
                        const snap = parsed as DatabaseBackupSnapshot;
                        svc.restoreSnapshot(db, snap);
                        out(
                            JSON.stringify(
                                { ok: true, dbPath, encrypted: false, exportedAt: snap.exportedAt },
                                null,
                                2
                            )
                        );
                    }
                    return 0;
                } finally {
                    db.close();
                }
            }

            case 'sync': {
                const sub = positionals[1] ?? 'status';
                const policyFlag = getStringFlag(flags, 'policy');
                const policy: ConflictPolicy = policyFlag === 'lww' ? 'lww' : 'manual';
                const db = new SqliteDatabaseManager(dbPath);
                try {
                    db.migrate();
                    const sync = new SyncService({
                        deviceId: resolveDeviceId(flags, dbPath),
                        db,
                        conflictPolicy: policy
                    });

                    if (sub === 'status') {
                        const batch = sync.collectDeltas(0);
                        out(
                            JSON.stringify(
                                {
                                    ok: true,
                                    deviceId: sync.deviceId,
                                    policy: sync.conflictPolicy,
                                    currentHlc: sync.currentHlc,
                                    outboxPending: sync.listOutbox(false).length,
                                    pendingConflicts: sync.listConflicts('pending').length,
                                    deltaCount: batch.deltas.length
                                },
                                null,
                                2
                            )
                        );
                        return 0;
                    }
                    if (sub === 'export') {
                        out(JSON.stringify(sync.collectDeltas(0), null, 2));
                        return 0;
                    }
                    if (sub === 'conflicts') {
                        out(JSON.stringify(sync.listConflicts('pending'), null, 2));
                        return 0;
                    }
                    if (sub === 'resolve') {
                        const conflictId = positionals[2];
                        const winner = positionals[3] as ConflictWinner | undefined;
                        if (!conflictId || (winner !== 'local' && winner !== 'remote')) {
                            err('Usage: aurelian sync resolve <conflictId> <local|remote>');
                            return 1;
                        }
                        const resolved = sync.resolveConflict(conflictId, winner);
                        out(JSON.stringify({ ok: true, resolved }, null, 2));
                        return 0;
                    }
                    err(`Unknown sync subcommand "${sub}". Expected status, export, conflicts, or resolve.`);
                    return 1;
                } finally {
                    db.close();
                }
            }

            case 'plugin': {
                const sub = positionals[1];
                if (sub !== 'list') {
                    err('Usage: aurelian plugin list');
                    return 1;
                }
                const kernel = new AurelianKernel();
                const manager = new PluginManager({ kernel });
                out(
                    JSON.stringify(
                        {
                            ok: true,
                            loaded: manager.listLoaded(),
                            marketplace: manager.marketplace.listCatalog()
                        },
                        null,
                        2
                    )
                );
                return 0;
            }

            case 'status': {
                const targetDb = existsSync(dbPath) || getStringFlag(flags, 'db') ? dbPath : null;
                const runtime = await createRuntimeOrFallback(targetDb);
                await runtime.boot();
                try {
                    out(
                        JSON.stringify(
                            {
                                ok: true,
                                storageMode: runtime.storageService.mode,
                                health: runtime.kernel.getHealth(),
                                metrics: runtime.kernel.getMetrics()
                            },
                            null,
                            2
                        )
                    );
                    return 0;
                } finally {
                    runtime.disposeListeners?.();
                    await runtime.shutdown();
                }
            }

            case 'dispatch': {
                const commandType = positionals[1];
                if (!commandType) {
                    err('Usage: aurelian dispatch <commandType> [jsonPayload]');
                    return 1;
                }
                const payload = parseJsonObject(positionals[2]);
                const targetDb = existsSync(dbPath) || getStringFlag(flags, 'db') ? dbPath : null;
                const runtime = await createRuntimeOrFallback(targetDb);
                await runtime.boot();
                try {
                    const res = await runtime.dispatchIntent(commandType, payload, { source: 'cli' });
                    out(
                        JSON.stringify(
                            {
                                success: res.success,
                                output: res.output ?? null,
                                ...(res.error ? { error: res.error.message } : {})
                            },
                            null,
                            2
                        )
                    );
                    return res.success ? 0 : 1;
                } finally {
                    runtime.disposeListeners?.();
                    await runtime.shutdown();
                }
            }

            case 'query': {
                const queryType = positionals[1];
                if (!queryType) {
                    err('Usage: aurelian query <queryType> [jsonPayload]');
                    return 1;
                }
                const payload = parseJsonObject(positionals[2]);
                const targetDb = existsSync(dbPath) || getStringFlag(flags, 'db') ? dbPath : null;
                const runtime = await createRuntimeOrFallback(targetDb);
                await runtime.boot();
                try {
                    const res = await runtime.query(queryType, payload, 'cli');
                    out(
                        JSON.stringify(
                            {
                                success: res.success,
                                output: res.output ?? null,
                                ...(res.error ? { error: res.error.message } : {})
                            },
                            null,
                            2
                        )
                    );
                    return res.success ? 0 : 1;
                } finally {
                    runtime.disposeListeners?.();
                    await runtime.shutdown();
                }
            }

            case 'start': {
                const portRaw = getStringFlag(flags, 'port') ?? process.env['PORT'] ?? '4100';
                const port = Number(portRaw);
                if (!Number.isInteger(port) || port < 0 || port > 65535) {
                    err(`Invalid port "${portRaw}".`);
                    return 1;
                }

                const runtime = await createRuntimeOrFallback(dbPath);
                await runtime.boot();

                const here = dirname(fileURLToPath(import.meta.url));
                const siblingWeb = resolve(here, '..', 'web');
                const webRoot = existsSync(siblingWeb)
                    ? siblingWeb
                    : resolve(here, '..', '..', 'src', 'web');
                const serverModPath = '../interaction/HttpServer.ts';
                const serverMod = (await import(serverModPath)) as {
                    AurelianHttpServer: new (opts: {
                        runtime: DynamicRuntime;
                        webRoot: string;
                        host?: string;
                        port?: number;
                    }) => {
                        start(): Promise<{ url: string; host: string; port: number }>;
                        stop(): Promise<void>;
                    };
                };

                const server = new serverMod.AurelianHttpServer({
                    runtime,
                    webRoot,
                    host: '127.0.0.1',
                    port
                });
                const addr = await server.start();
                out(`AURELIAN OS listening at ${addr.url}`);

                const shutdown = async (): Promise<void> => {
                    await server.stop();
                    runtime.disposeListeners?.();
                    await runtime.shutdown();
                    process.exit(0);
                };
                process.once('SIGINT', () => {
                    void shutdown();
                });
                process.once('SIGTERM', () => {
                    void shutdown();
                });
                return 0;
            }

            default:
                err(`Unknown command "${cmd}". Run "aurelian --help" for usage.`);
                return 1;
        }
    } catch (error) {
        err(error instanceof Error ? error.message : String(error));
        return 1;
    }
}

const isDirectExecution =
    typeof process.argv[1] === 'string' &&
    resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
    runCli(process.argv.slice(2))
        .then(code => {
            process.exitCode = code;
        })
        .catch((error: unknown) => {
            console.error(error instanceof Error ? error.message : String(error));
            process.exitCode = 1;
        });
}
