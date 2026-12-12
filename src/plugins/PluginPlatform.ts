// src/plugins/PluginPlatform.ts
//
// Phase 10 Plugin Platform: manifest validation, SHA-256 integrity verification,
// capability-scoped PluginContext, guarded Engine wrapper, Kernel RegisterEngine/UnregisterEngine
// dynamic lifecycle, and local MarketplaceRegistry (RFC-010 §5).

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type {
    Command,
    CommandPriority,
    CommandResult,
    Engine,
    Event,
    Kernel,
    Query,
    QueryResult,
    Unsubscribe
} from '../kernel/interfaces/index.ts';
import { BaseEngine } from '../engines/BaseEngine.ts';
import type { CommandHandler, QueryHandler } from '../engines/BaseEngine.ts';
import { InMemoryRepository } from '../storage/InMemoryRepository.ts';
import type { IRepository } from '../storage/IRepository.ts';
import type { StorageService } from '../services/StorageService.ts';
import type { AiCompletionRequest, AiCompletionResponse } from '../ai/types.ts';
import type { AiService } from '../services/AiService.ts';
import type { AuditLog } from '../security/AuditLog.ts';

import type { PlatformService, ServiceId } from '../kernel/interfaces/index.ts';

export const PLUGIN_PERMISSIONS = [
    'query:read',
    'command:dispatch',
    'event:subscribe',
    'storage:collection',
    'ai:complete'
] as const;

export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];

const PERMISSION_SET = new Set<string>(PLUGIN_PERMISSIONS);
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export interface PluginManifest {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly description?: string;
    readonly entry?: string;
    readonly sha256: string;
    readonly permissions: readonly PluginPermission[];
    readonly commands: readonly string[];
    readonly queries: readonly string[];
}

export interface PluginDeclarativeSpec {
    readonly commands?: Readonly<Record<string, CommandHandler>>;
    readonly queries?: Readonly<Record<string, QueryHandler>>;
    initialize?(): Promise<void> | void;
    start?(): Promise<void> | void;
    stop?(): Promise<void> | void;
    dispose?(): Promise<void> | void;
}

export type PluginFactory = (
    context: PluginContext
) => Engine | PluginDeclarativeSpec | Promise<Engine | PluginDeclarativeSpec>;

export interface DefinedPlugin {
    readonly manifest: PluginManifest;
    readonly factory: PluginFactory;
    readonly source?: string | Uint8Array;
}

export interface PluginContext {
    readonly pluginId: string;
    readonly permissions: readonly PluginPermission[];
    hasPermission(permission: PluginPermission): boolean;
    query<T = unknown>(type: string, payload?: unknown): Promise<QueryResult<T>>;
    dispatch<T = unknown>(
        type: string,
        payload?: unknown,
        options?: { priority?: CommandPriority }
    ): Promise<CommandResult<T>>;
    subscribe(eventType: string, callback: (event: Event) => void): Unsubscribe;
    collection<T extends { id: string }>(name: string): IRepository<T>;
    completeAi(request: AiCompletionRequest): Promise<AiCompletionResponse>;
}

export interface LoadedPluginInfo {
    readonly manifest: PluginManifest;
    readonly loadedAt: number;
    readonly started: boolean;
}

export interface LoadPluginOptions {
    readonly source?: string | Uint8Array;
    readonly sourcePath?: string;
}

export interface MarketplaceListing {
    readonly manifest: PluginManifest;
    readonly source?: string | Uint8Array;
    readonly factory?: PluginFactory;
    readonly publisher?: string;
    readonly tags?: readonly string[];
    readonly registeredAt: number;
}

export interface PluginManagerOptions {
    readonly kernel: Kernel;
    readonly storageService?: StorageService;
    readonly aiService?: AiService;
    readonly auditLog?: AuditLog;
    readonly marketplace?: MarketplaceRegistry;
}

export class PluginValidationError extends Error {
    readonly problems: readonly string[];

    constructor(problems: readonly string[]) {
        super(`Invalid plugin manifest: ${problems.join('; ')}`);
        this.name = 'PluginValidationError';
        this.problems = problems;
    }
}

export class PluginIntegrityError extends Error {
    readonly pluginId: string;

    constructor(pluginId: string, message: string) {
        super(message);
        this.name = 'PluginIntegrityError';
        this.pluginId = pluginId;
    }
}

export class PermissionDeniedError extends Error {
    readonly pluginId: string;
    readonly capability: string;

    constructor(pluginId: string, capability: string) {
        super(`Plugin "${pluginId}" denied access to capability "${capability}".`);
        this.name = 'PermissionDeniedError';
        this.pluginId = pluginId;
        this.capability = capability;
    }
}

export function sha256Hex(payload: string | Uint8Array): string {
    return createHash('sha256').update(payload).digest('hex');
}

function constantTimeSha256Match(expectedHex: string, payload: string | Uint8Array): boolean {
    if (!SHA256_HEX_RE.test(expectedHex)) return false;
    const expected = Buffer.from(expectedHex.toLowerCase(), 'hex');
    const actual = Buffer.from(sha256Hex(payload), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function validatePluginManifest(manifest: unknown): PluginManifest {
    if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
        throw new PluginValidationError(['manifest must be an object']);
    }

    const rec = manifest as Record<string, unknown>;
    const problems: string[] = [];

    const reqNonEmpty = (key: string): void => {
        const val = rec[key];
        if (typeof val !== 'string' || val.trim().length === 0) {
            problems.push(`${key} must be a non-empty string`);
        }
    };
    const checkStringArray = (key: string, validator?: (v: string) => boolean, hint?: string): void => {
        const arr = rec[key];
        if (!Array.isArray(arr)) {
            problems.push(`${key} must be an array`);
            return;
        }
        for (const item of arr) {
            if (typeof item !== 'string' || item.trim().length === 0 || (validator && !validator(item))) {
                problems.push(hint ?? `${key} entries must be non-empty strings`);
                break;
            }
        }
    };

    reqNonEmpty('id');
    reqNonEmpty('name');
    reqNonEmpty('version');

    if (typeof rec['sha256'] !== 'string' || !SHA256_HEX_RE.test(rec['sha256'])) {
        problems.push('sha256 must be a 64-character hex digest');
    }
    if (rec['description'] !== undefined && typeof rec['description'] !== 'string') {
        problems.push('description must be a string when provided');
    }
    if (rec['entry'] !== undefined && typeof rec['entry'] !== 'string') {
        problems.push('entry must be a string when provided');
    }

    checkStringArray(
        'permissions',
        p => PERMISSION_SET.has(p),
        `permissions entries must be one of: ${PLUGIN_PERMISSIONS.join(', ')}`
    );
    checkStringArray('commands');
    checkStringArray('queries');

    if (problems.length > 0) {
        throw new PluginValidationError(problems);
    }

    return {
        id: (rec['id'] as string).trim(),
        name: (rec['name'] as string).trim(),
        version: (rec['version'] as string).trim(),
        ...(rec['description'] !== undefined ? { description: rec['description'] as string } : {}),
        ...(rec['entry'] !== undefined ? { entry: rec['entry'] as string } : {}),
        sha256: (rec['sha256'] as string).toLowerCase(),
        permissions: [...new Set(rec['permissions'] as PluginPermission[])],
        commands: [...(rec['commands'] as string[])],
        queries: [...(rec['queries'] as string[])]
    };
}

export function definePlugin(
    manifest: PluginManifest,
    factory: PluginFactory,
    source?: string | Uint8Array
): DefinedPlugin {
    const validated = validatePluginManifest(manifest);
    if (typeof factory !== 'function') {
        throw new TypeError('definePlugin requires a factory function.');
    }
    return {
        manifest: validated,
        factory,
        ...(source !== undefined ? { source } : {})
    };
}

function isEngineInstance(value: unknown): value is Engine {
    if (value === null || typeof value !== 'object') return false;
    const rec = value as Record<string, unknown>;
    return (
        typeof rec['initialize'] === 'function' &&
        typeof rec['start'] === 'function' &&
        typeof rec['stop'] === 'function' &&
        typeof rec['dispose'] === 'function' &&
        typeof rec['canHandle'] === 'function' &&
        typeof rec['execute'] === 'function' &&
        typeof rec['canHandleQuery'] === 'function' &&
        typeof rec['executeQuery'] === 'function'
    );
}

class DeclarativePluginEngine extends BaseEngine {
    readonly #spec: PluginDeclarativeSpec;

    constructor(manifest: PluginManifest, spec: PluginDeclarativeSpec) {
        super(manifest.id, manifest.name, manifest.version);
        this.#spec = spec;
        for (const [type, handler] of Object.entries(spec.commands ?? {})) {
            this.handleCommand(type, handler);
        }
        for (const [type, handler] of Object.entries(spec.queries ?? {})) {
            this.handleQuery(type, handler);
        }
    }

    override async initialize(): Promise<void> {
        await this.#spec.initialize?.();
    }

    override async start(): Promise<void> {
        await this.#spec.start?.();
    }

    override async stop(): Promise<void> {
        await this.#spec.stop?.();
    }

    override async dispose(): Promise<void> {
        await this.#spec.dispose?.();
    }
}

class GuardedPluginEngine implements Engine {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly #inner: Engine;
    readonly #declaredCommands: Set<string>;
    readonly #declaredQueries: Set<string>;
    readonly #onDispose: () => void;
    readonly #auditLog?: AuditLog;

    constructor(
        manifest: PluginManifest,
        inner: Engine,
        onDispose: () => void,
        auditLog?: AuditLog
    ) {
        this.id = manifest.id;
        this.name = manifest.name;
        this.version = manifest.version;
        this.#inner = inner;
        this.#declaredCommands = new Set(manifest.commands);
        this.#declaredQueries = new Set(manifest.queries);
        this.#onDispose = onDispose;
        this.#auditLog = auditLog;
    }

    async initialize(): Promise<void> {
        await this.#inner.initialize();
    }

    async start(): Promise<void> {
        await this.#inner.start();
    }

    async stop(): Promise<void> {
        await this.#inner.stop();
    }

    async dispose(): Promise<void> {
        try {
            await this.#inner.dispose();
        } finally {
            this.#onDispose();
        }
    }

    canHandle(command: Command): boolean {
        return this.#declaredCommands.has(command.type) && this.#inner.canHandle(command);
    }

    async execute(command: Command): Promise<CommandResult> {
        if (!this.#declaredCommands.has(command.type)) {
            this.#auditLog?.record({
                actor: `plugin:${this.id}`,
                action: 'plugin:undeclared-command',
                resource: command.type,
                outcome: 'denied'
            });
            return {
                success: false,
                events: [],
                error: new PermissionDeniedError(this.id, `undeclared command "${command.type}"`)
            };
        }
        return this.#inner.execute(command);
    }

    canHandleQuery(query: Query): boolean {
        return this.#declaredQueries.has(query.type) && this.#inner.canHandleQuery(query);
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        if (!this.#declaredQueries.has(query.type)) {
            this.#auditLog?.record({
                actor: `plugin:${this.id}`,
                action: 'plugin:undeclared-query',
                resource: query.type,
                outcome: 'denied'
            });
            return {
                success: false,
                error: new PermissionDeniedError(this.id, `undeclared query "${query.type}"`)
            };
        }
        return this.#inner.executeQuery(query);
    }
}

export class MarketplaceRegistry {
    readonly #listings = new Map<string, MarketplaceListing>();

    registerListing(
        listing: Omit<MarketplaceListing, 'registeredAt'> & { readonly registeredAt?: number }
    ): MarketplaceListing {
        const manifest = validatePluginManifest(listing.manifest);
        if (listing.source !== undefined && !constantTimeSha256Match(manifest.sha256, listing.source)) {
            throw new PluginIntegrityError(
                manifest.id,
                `Marketplace listing "${manifest.id}" failed SHA-256 verification.`
            );
        }

        const stored: MarketplaceListing = {
            manifest,
            ...(listing.source !== undefined ? { source: listing.source } : {}),
            ...(listing.factory !== undefined ? { factory: listing.factory } : {}),
            ...(listing.publisher !== undefined ? { publisher: listing.publisher } : {}),
            ...(listing.tags !== undefined ? { tags: [...listing.tags] } : {}),
            registeredAt: listing.registeredAt ?? Date.now()
        };
        this.#listings.set(manifest.id, stored);
        return stored;
    }

    getListing(pluginId: string): MarketplaceListing | undefined {
        return this.#listings.get(pluginId);
    }

    listCatalog(): MarketplaceListing[] {
        return [...this.#listings.values()];
    }

    searchCatalog(query: string): MarketplaceListing[] {
        const term = query.trim().toLowerCase();
        if (!term) return this.listCatalog();
        return [...this.#listings.values()].filter(entry => {
            const haystack = [
                entry.manifest.id,
                entry.manifest.name,
                entry.manifest.description ?? '',
                entry.publisher ?? '',
                ...(entry.tags ?? [])
            ]
                .join(' ')
                .toLowerCase();
            return haystack.includes(term);
        });
    }

    verifyListingChecksum(
        idOrListing: string | MarketplaceListing,
        sourceOverride?: string | Uint8Array
    ): boolean {
        const listing =
            typeof idOrListing === 'string' ? this.#listings.get(idOrListing) : idOrListing;
        if (!listing) return false;
        const payload = sourceOverride ?? listing.source;
        if (payload === undefined) return false;
        return constantTimeSha256Match(listing.manifest.sha256, payload);
    }
}

export class PluginManager implements PlatformService {
    readonly id: ServiceId = 'service:plugin';
    readonly name = 'PluginManager';
    readonly version = '0.1.0';
    readonly dependencies?: readonly ServiceId[] = undefined;

    readonly #kernel: Kernel;
    readonly #storageService?: StorageService;
    readonly #aiService?: AiService;
    readonly #auditLog?: AuditLog;
    readonly #loaded = new Map<string, LoadedPluginInfo>();
    readonly #memoryCollections = new Map<string, InMemoryRepository<{ id: string }>>();
    readonly marketplace: MarketplaceRegistry;

    constructor(options: PluginManagerOptions) {
        this.#kernel = options.kernel;
        this.#storageService = options.storageService;
        this.#aiService = options.aiService;
        this.#auditLog = options.auditLog;
        this.marketplace = options.marketplace ?? new MarketplaceRegistry();
    }

    async initialize(): Promise<void> {
        // no-op: plugins loaded explicitly via load()
    }

    async start(): Promise<void> {
        // no-op
    }

    async stop(): Promise<void> {
        // unload all loaded plugins gracefully
        for (const pluginId of this.#loaded.keys()) {
            try {
                await this.unload(pluginId);
            } catch {
                // best effort
            }
        }
    }

    async dispose(): Promise<void> {
        // cleanup memory collections
        this.#memoryCollections.clear();
        this.#loaded.clear();
    }

    async load(plugin: DefinedPlugin, options: LoadPluginOptions = {}): Promise<LoadedPluginInfo> {
        const manifest = validatePluginManifest(plugin.manifest);
        if (this.#loaded.has(manifest.id)) {
            throw new Error(`Plugin "${manifest.id}" is already loaded.`);
        }

        const payload = this.#resolveSourcePayload(manifest, plugin.source, options);
        if (payload !== undefined && !constantTimeSha256Match(manifest.sha256, payload)) {
            this.#auditLog?.record({
                actor: `plugin:${manifest.id}`,
                action: 'plugin:verify',
                resource: manifest.id,
                outcome: 'denied',
                details: { reason: 'sha256-mismatch', expected: manifest.sha256 }
            });
            throw new PluginIntegrityError(
                manifest.id,
                `Plugin "${manifest.id}" failed SHA-256 checksum verification.`
            );
        }

        const subscriptions = new Set<Unsubscribe>();
        const cleanupSubscriptions = (): void => {
            for (const unsub of subscriptions) unsub();
            subscriptions.clear();
        };

        const context = this.#buildContext(manifest, subscriptions);
        const produced = await plugin.factory(context);
        const innerEngine = isEngineInstance(produced)
            ? produced
            : new DeclarativePluginEngine(manifest, produced);
        const guarded = new GuardedPluginEngine(
            manifest,
            innerEngine,
            cleanupSubscriptions,
            this.#auditLog
        );

        const res = await this.#kernel.commandBus.dispatch({
            id: `cmd-${randomUUID()}`,
            type: 'RegisterEngine',
            payload: { engine: guarded },
            metadata: {
                correlationId: `corr-${randomUUID()}`,
                source: `plugin-manager:${manifest.id}`,
                createdAt: Date.now()
            }
        });

        if (!res.success) {
            cleanupSubscriptions();
            this.#auditLog?.record({
                actor: `plugin:${manifest.id}`,
                action: 'plugin:load',
                resource: manifest.id,
                outcome: 'failure',
                details: { reason: res.error?.message ?? 'RegisterEngine failed' }
            });
            throw res.error ?? new Error(`Failed to register plugin "${manifest.id}".`);
        }

        const output = res.output as { started?: boolean } | undefined;
        const info: LoadedPluginInfo = {
            manifest,
            loadedAt: Date.now(),
            started: output?.started ?? false
        };
        this.#loaded.set(manifest.id, info);

        this.#auditLog?.record({
            actor: `plugin:${manifest.id}`,
            action: 'plugin:load',
            resource: manifest.id,
            outcome: 'success',
            details: { version: manifest.version, permissions: manifest.permissions }
        });

        return info;
    }

    async unload(pluginId: string): Promise<void> {
        if (!this.#loaded.has(pluginId)) {
            throw new Error(`Plugin "${pluginId}" is not loaded.`);
        }

        if (this.#kernel.state === 'Ready' || this.#kernel.state === 'Running') {
            const res = await this.#kernel.commandBus.dispatch({
                id: `cmd-${randomUUID()}`,
                type: 'UnregisterEngine',
                payload: { engineId: pluginId },
                metadata: {
                    correlationId: `corr-${randomUUID()}`,
                    source: `plugin-manager:${pluginId}`,
                    createdAt: Date.now()
                }
            });
            if (!res.success) {
                throw res.error ?? new Error(`Failed to unregister plugin "${pluginId}".`);
            }
        } else {
            const eng = this.#kernel.registry.getEngine(pluginId);
            this.#kernel.registry.unregister(pluginId);
            await eng?.dispose();
        }

        this.#loaded.delete(pluginId);
        this.#auditLog?.record({
            actor: `plugin:${pluginId}`,
            action: 'plugin:unload',
            resource: pluginId,
            outcome: 'success'
        });
    }

    async installFromMarketplace(
        pluginId: string,
        options: LoadPluginOptions & { readonly factory?: PluginFactory } = {}
    ): Promise<LoadedPluginInfo> {
        const listing = this.marketplace.getListing(pluginId);
        if (!listing) {
            throw new Error(`Marketplace listing "${pluginId}" not found.`);
        }
        const factory = options.factory ?? listing.factory;
        if (!factory) {
            throw new Error(`Marketplace listing "${pluginId}" has no executable plugin factory.`);
        }
        return this.load(
            {
                manifest: listing.manifest,
                factory,
                ...(listing.source !== undefined ? { source: listing.source } : {})
            },
            options
        );
    }

    listLoaded(): LoadedPluginInfo[] {
        return [...this.#loaded.values()];
    }

    getLoaded(pluginId: string): LoadedPluginInfo | undefined {
        return this.#loaded.get(pluginId);
    }

    #resolveSourcePayload(
        manifest: PluginManifest,
        inlineSource: string | Uint8Array | undefined,
        options: LoadPluginOptions
    ): string | Uint8Array | undefined {
        if (options.source !== undefined) return options.source;
        if (inlineSource !== undefined) return inlineSource;
        if (options.sourcePath !== undefined) {
            try {
                return readFileSync(options.sourcePath);
            } catch (err) {
                throw new PluginIntegrityError(
                    manifest.id,
                    `Failed to read plugin source "${options.sourcePath}": ${
                        err instanceof Error ? err.message : String(err)
                    }`
                );
            }
        }
        return undefined;
    }

    #buildContext(manifest: PluginManifest, subscriptions: Set<Unsubscribe>): PluginContext {
        const granted = new Set<PluginPermission>(manifest.permissions);
        const requirePermission = (permission: PluginPermission): void => {
            if (!granted.has(permission)) {
                this.#auditLog?.record({
                    actor: `plugin:${manifest.id}`,
                    action: 'plugin:capability',
                    resource: permission,
                    outcome: 'denied'
                });
                throw new PermissionDeniedError(manifest.id, permission);
            }
        };

        return {
            pluginId: manifest.id,
            permissions: [...manifest.permissions],
            hasPermission: permission => granted.has(permission),
            query: async <T = unknown>(type: string, payload: unknown = {}): Promise<QueryResult<T>> => {
                requirePermission('query:read');
                return (await this.#kernel.queryBus.execute({
                    id: `qry-${randomUUID()}`,
                    type,
                    payload,
                    metadata: {
                        correlationId: `corr-${randomUUID()}`,
                        source: `plugin:${manifest.id}`,
                        createdAt: Date.now()
                    }
                })) as QueryResult<T>;
            },
            dispatch: async <T = unknown>(
                type: string,
                payload: unknown = {},
                options?: { priority?: CommandPriority }
            ): Promise<CommandResult<T>> => {
                requirePermission('command:dispatch');
                return (await this.#kernel.commandBus.dispatch({
                    id: `cmd-${randomUUID()}`,
                    type,
                    payload,
                    metadata: {
                        correlationId: `corr-${randomUUID()}`,
                        source: `plugin:${manifest.id}`,
                        createdAt: Date.now(),
                        ...(options?.priority !== undefined ? { priority: options.priority } : {})
                    }
                })) as CommandResult<T>;
            },
            subscribe: (eventType: string, callback: (event: Event) => void): Unsubscribe => {
                requirePermission('event:subscribe');
                const rawUnsub = this.#kernel.eventBus.subscribe(eventType, callback);
                const tracked: Unsubscribe = () => {
                    subscriptions.delete(tracked);
                    rawUnsub();
                };
                subscriptions.add(tracked);
                return tracked;
            },
            collection: <T extends { id: string }>(name: string): IRepository<T> => {
                requirePermission('storage:collection');
                const scopedName = `plugin:${manifest.id}:${name.trim()}`;
                if (this.#storageService !== undefined) {
                    return this.#storageService.collection<T>(scopedName);
                }
                let repo = this.#memoryCollections.get(scopedName);
                if (!repo) {
                    repo = new InMemoryRepository<{ id: string }>();
                    this.#memoryCollections.set(scopedName, repo);
                }
                return repo as unknown as IRepository<T>;
            },
            completeAi: async (request: AiCompletionRequest): Promise<AiCompletionResponse> => {
                requirePermission('ai:complete');
                if (this.#aiService === undefined) {
                    throw new Error('AiService is not configured in PluginManager.');
                }
                return this.#aiService.provider.complete(request);
            }
        };
    }
}
