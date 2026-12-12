// src/sdk/index.ts
//
// Phase 15 Public SDK curated barrel (RFC-010 §8).
// Re-exports Kernel contracts, BaseEngine, Storage, PluginPlatform, Security, Sync, and Platform adapters.

// Kernel
export { AurelianKernel, KERNEL_VERSION, KernelNotReadyError } from '../kernel/core/AurelianKernel.ts';
export {
    CommandPriorities,
    DISPATCHABLE_STATES,
    HealthStatuses,
    KernelEvents,
    KernelStates,
    LEGAL_TRANSITIONS,
    SAFE_MODE_ALLOWED_COMMANDS,
    SAFE_MODE_ALLOWED_QUERIES
} from '../kernel/interfaces/index.ts';
export type {
    AttentionPolicy,
    CausationId,
    Command,
    CommandBus,
    CommandId,
    CommandMetadata,
    CommandPriority,
    CommandResult,
    ComponentHealth,
    CorrelationId,
    Engine,
    EngineId,
    EngineRegisteredPayload,
    EngineRegistry,
    EngineUnregisteredPayload,
    Event,
    EventBus,
    EventId,
    HealthStatus,
    IntentDispatchedPayload,
    Kernel,
    KernelEventType,
    KernelHealth,
    KernelMetrics,
    KernelState,
    KernelStateChangedPayload,
    LatencyMetrics,
    MemoryMetrics,
    PlatformService,
    Query,
    QueryBus,
    QueryId,
    QueryMetadata,
    QueryResult,
    SafeModePayload,
    ServiceId,
    ServiceRegisteredPayload,
    ServiceRegistry,
    Unsubscribe
} from '../kernel/interfaces/index.ts';

// Engine Base
export { BaseEngine } from '../engines/BaseEngine.ts';
export type { CommandHandler, QueryHandler } from '../engines/BaseEngine.ts';

// Storage & Security Primitives
export { cloneValidEntity } from '../storage/IRepository.ts';
export type {
    IRepository,
    IndexedKnowledgeEntry,
    SearchHit,
    SearchIndex
} from '../storage/IRepository.ts';
export { InMemoryRepository } from '../storage/InMemoryRepository.ts';
export { StorageService } from '../services/StorageService.ts';
export { SqliteDatabaseManager } from '../storage/sqlite/SqliteDatabaseManager.ts';
export type { AppliedMigration, ChangelogExtras, SyncChangelogEntry } from '../storage/sqlite/SqliteDatabaseManager.ts';
export { SqliteRepository } from '../storage/sqlite/SqliteRepository.ts';
export type { SqliteRepositoryOptions } from '../storage/sqlite/SqliteRepository.ts';
export { BackupService } from '../storage/security/BackupService.ts';
export type { DatabaseBackupSnapshot } from '../storage/security/BackupService.ts';
export { decryptString, encryptString, VaultIntegrityError } from '../storage/security/CryptoVault.ts';
export type { EncryptedEnvelope } from '../storage/security/CryptoVault.ts';

// AI Service & Local Deterministic Provider
export { AiService } from '../services/AiService.ts';
export { LocalHeuristicAiProvider } from '../ai/LocalHeuristicAiProvider.ts';
export type {
    AiCompletionRequest,
    AiCompletionResponse,
    AiEmbeddingResponse,
    AiPromptMessage,
    AiProvider,
    AiToolDefinition
} from '../ai/types.ts';

// Plugin Platform (Phase 10)
export {
    definePlugin,
    MarketplaceRegistry,
    PermissionDeniedError,
    PLUGIN_PERMISSIONS,
    PluginIntegrityError,
    PluginManager,
    PluginValidationError,
    sha256Hex,
    validatePluginManifest
} from '../plugins/PluginPlatform.ts';
export type {
    DefinedPlugin,
    LoadedPluginInfo,
    LoadPluginOptions,
    MarketplaceListing,
    PluginContext,
    PluginDeclarativeSpec,
    PluginFactory,
    PluginManagerOptions,
    PluginManifest,
    PluginPermission
} from '../plugins/PluginPlatform.ts';

// Security (Phase 11)
export { AUDIT_GENESIS_HASH, AuditLog } from '../security/AuditLog.ts';
export type {
    AuditEntry,
    AuditRecordInput,
    AuditVerificationResult
} from '../security/AuditLog.ts';
export {
    AUTH_SCOPES,
    AuthManager,
    ForbiddenError,
    PermissionGuard,
    SecretVault,
    UnauthorizedError
} from '../security/AuthManager.ts';
export type {
    ActorIdentity,
    AuthIdentityRecord,
    AuthManagerOptions,
    AuthMode,
    AuthScope,
    AuthTokenClaims,
    StoredSecretRecord,
    TokenVerificationResult
} from '../security/AuthManager.ts';

// Synchronization (Phase 12)
export {
    compareHlc,
    formatHlc,
    mergeHlc,
    nextHlc,
    parseHlc,
    SyncService
} from '../sync/SyncService.ts';
export type {
    ConflictPolicy,
    ConflictWinner,
    ParsedHlc,
    SyncApplyResult,
    SyncBatch,
    SyncConflict,
    SyncDeltaPacket,
    SyncOutboxItem,
    SyncPeer,
    SyncPushResult,
    SyncServiceOptions
} from '../sync/SyncService.ts';

// Platform Helpers (Phase 13/16)
export { CrashReporter, redactSensitiveText } from '../platform/CrashReporter.ts';
export type {
    CrashFailureRecord,
    CrashReporterOptions,
    ReporterTarget,
    StoredCrashReport
} from '../platform/CrashReporter.ts';
export * as desktop from '../platform/desktop.ts';
