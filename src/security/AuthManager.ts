// src/security/AuthManager.ts
//
// Phase 11 local-first security: scrypt identity enrollment, HMAC-SHA256 session tokens
// verified with timingSafeEqual, RBAC scope enforcement, and AES-256-GCM SecretVault (RFC-010 §6).

import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { IRepository } from '../storage/IRepository.ts';
import { decryptString, encryptString } from '../storage/security/CryptoVault.ts';
import type { EncryptedEnvelope } from '../storage/security/CryptoVault.ts';
import type { AuditLog } from './AuditLog.ts';

export type AuthMode = 'open-local' | 'token-required';

export const AUTH_SCOPES = ['read', 'write', 'sync', 'plugin', 'admin'] as const;
export type AuthScope = (typeof AUTH_SCOPES)[number];

const SCOPE_SET = new Set<string>(AUTH_SCOPES);
const IDENTITY_RECORD_ID = 'local-identity';
const MIN_PASSPHRASE_LENGTH = 8;
const SCRYPT_SALT_BYTES = 32;
const SCRYPT_HASH_BYTES = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;
const DEFAULT_TTL_MS = 3_600_000;

export interface AuthIdentityRecord {
    readonly id: string;
    readonly saltHex: string;
    readonly hashHex: string;
    readonly createdAt: number;
}

export interface StoredSecretRecord {
    readonly id: string;
    readonly envelope: EncryptedEnvelope;
    readonly updatedAt: number;
}

export interface ActorIdentity {
    readonly actor?: string;
    readonly scopes: readonly AuthScope[];
}

export interface AuthTokenClaims {
    readonly sub: string;
    readonly actor: string;
    readonly scopes: readonly AuthScope[];
    readonly iat: number;
    readonly exp: number;
    readonly jti: string;
}

export interface TokenVerificationResult {
    readonly valid: boolean;
    readonly claims?: AuthTokenClaims;
    readonly reason?: string;
}

import type { PlatformService, ServiceId } from '../kernel/interfaces/index.ts';

export interface AuthManagerOptions {
    readonly authMode?: AuthMode;
    readonly identityRepo?: IRepository<AuthIdentityRecord>;
    readonly secretsRepo?: IRepository<StoredSecretRecord>;
    readonly auditLog?: AuditLog;
    readonly hmacSecret?: string | Uint8Array;
    readonly defaultTtlMs?: number;
    readonly now?: () => number;
}

export class UnauthorizedError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'UnauthorizedError';
    }
}

export class ForbiddenError extends Error {
    readonly requiredScope: AuthScope;

    constructor(requiredScope: AuthScope, message?: string) {
        super(message ?? `Actor lacks required scope "${requiredScope}".`);
        this.name = 'ForbiddenError';
        this.requiredScope = requiredScope;
    }
}

function assertValidPassphrase(passphrase: string): void {
    if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
        throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
    }
}

function normalizeScopes(scopes: readonly AuthScope[]): AuthScope[] {
    const out: AuthScope[] = [];
    for (const scope of scopes) {
        if (typeof scope !== 'string' || !SCOPE_SET.has(scope)) {
            throw new TypeError(`Unsupported auth scope "${String(scope)}".`);
        }
        if (!out.includes(scope)) out.push(scope);
    }
    return out;
}

export class SecretVault {
    readonly #repo: IRepository<StoredSecretRecord> | null;
    readonly #memory = new Map<string, StoredSecretRecord>();
    readonly #auditLog?: AuditLog;

    constructor(repo?: IRepository<StoredSecretRecord>, auditLog?: AuditLog) {
        this.#repo = repo ?? null;
        this.#auditLog = auditLog;
    }

    async setSecret(name: string, plaintext: string, passphrase: string): Promise<void> {
        if (typeof name !== 'string' || name.trim().length === 0) {
            throw new TypeError('Secret name must be a non-empty string.');
        }
        const key = name.trim();
        const record: StoredSecretRecord = {
            id: key,
            envelope: encryptString(plaintext, passphrase),
            updatedAt: Date.now()
        };
        if (this.#repo !== null) {
            await this.#repo.save(record);
        } else {
            this.#memory.set(key, record);
        }
        this.#auditLog?.record({
            actor: 'security:vault',
            action: 'secret:set',
            resource: key,
            outcome: 'success'
        });
    }

    async getSecret(name: string, passphrase: string): Promise<string | null> {
        const key = name.trim();
        const record =
            this.#repo !== null ? await this.#repo.getById(key) : (this.#memory.get(key) ?? null);
        if (!record) return null;

        try {
            const plaintext = decryptString(record.envelope, passphrase);
            this.#auditLog?.record({
                actor: 'security:vault',
                action: 'secret:get',
                resource: key,
                outcome: 'success'
            });
            return plaintext;
        } catch (err) {
            this.#auditLog?.record({
                actor: 'security:vault',
                action: 'secret:get',
                resource: key,
                outcome: 'denied',
                details: { reason: err instanceof Error ? err.message : String(err) }
            });
            throw err;
        }
    }

    async hasSecret(name: string): Promise<boolean> {
        const key = name.trim();
        if (this.#repo !== null) return (await this.#repo.getById(key)) !== null;
        return this.#memory.has(key);
    }

    async deleteSecret(name: string): Promise<boolean> {
        const key = name.trim();
        const deleted =
            this.#repo !== null ? await this.#repo.delete(key) : this.#memory.delete(key);
        this.#auditLog?.record({
            actor: 'security:vault',
            action: 'secret:delete',
            resource: key,
            outcome: deleted ? 'success' : 'noop'
        });
        return deleted;
    }

    async listSecretNames(): Promise<string[]> {
        if (this.#repo !== null) {
            const all = await this.#repo.getAll();
            return all.map(r => r.id).sort();
        }
        return [...this.#memory.keys()].sort();
    }
}

export class AuthManager implements PlatformService {
    readonly id: ServiceId = 'service:auth';
    readonly name = 'Auth';
    readonly version = '0.1.0';
    readonly dependencies?: readonly ServiceId[] = undefined;

    #authMode: AuthMode;
    readonly #identityRepo: IRepository<AuthIdentityRecord> | null;
    readonly #auditLog?: AuditLog;
    readonly #hmacSecret: Buffer;
    readonly #defaultTtlMs: number;
    readonly #now: () => number;
    readonly #actorScopes = new Map<string, Set<AuthScope>>();
    #identity: AuthIdentityRecord | null = null;
    readonly secrets: SecretVault;

    constructor(options: AuthManagerOptions = {}) {
        this.#authMode = options.authMode ?? 'open-local';
        this.#identityRepo = options.identityRepo ?? null;
        this.#auditLog = options.auditLog;
        this.#defaultTtlMs = options.defaultTtlMs ?? DEFAULT_TTL_MS;
        this.#now = options.now ?? (() => Date.now());

        if (options.hmacSecret !== undefined) {
            const key =
                typeof options.hmacSecret === 'string'
                    ? Buffer.from(options.hmacSecret, 'utf8')
                    : Buffer.from(options.hmacSecret);
            if (key.length === 0) {
                throw new TypeError('AuthManager hmacSecret must not be empty.');
            }
            this.#hmacSecret = key;
        } else {
            this.#hmacSecret = randomBytes(32);
        }

        this.secrets = new SecretVault(options.secretsRepo, this.#auditLog);
    }

    get authMode(): AuthMode {
        return this.#authMode;
    }

    setAuthMode(mode: AuthMode): void {
        if (mode !== 'open-local' && mode !== 'token-required') {
            throw new TypeError(`Unsupported authMode "${String(mode)}".`);
        }
        this.#authMode = mode;
    }

    async isInitialized(): Promise<boolean> {
        if (this.#identity !== null) return true;
        if (this.#identityRepo !== null) {
            this.#identity = await this.#identityRepo.getById(IDENTITY_RECORD_ID);
        }
        return this.#identity !== null;
    }

    async enroll(passphrase: string): Promise<{ initialized: true; saltHex: string; createdAt: number }> {
        assertValidPassphrase(passphrase);

        const salt = randomBytes(SCRYPT_SALT_BYTES);
        const derived = scryptSync(passphrase, salt, SCRYPT_HASH_BYTES, SCRYPT_OPTIONS);
        const record: AuthIdentityRecord = {
            id: IDENTITY_RECORD_ID,
            saltHex: salt.toString('hex'),
            hashHex: derived.toString('hex'),
            createdAt: this.#now()
        };

        this.#identity = record;
        if (this.#identityRepo !== null) {
            await this.#identityRepo.save(record);
        }

        this.#auditLog?.record({
            actor: 'security:auth',
            action: 'identity:initialize',
            resource: IDENTITY_RECORD_ID,
            outcome: 'success'
        });

        return { initialized: true, saltHex: record.saltHex, createdAt: record.createdAt };
    }

    async initialize(): Promise<void> {
        if (this.#identityRepo !== null) {
            this.#identity = await this.#identityRepo.getById(IDENTITY_RECORD_ID);
        }
    }

    async start(): Promise<void> {
        // no-op
    }

    async stop(): Promise<void> {
        // no-op
    }

    async dispose(): Promise<void> {
        this.#actorScopes.clear();
        this.#identity = null;
    }

    async verifyPassphrase(passphrase: string): Promise<boolean> {
        if (typeof passphrase !== 'string' || passphrase.length === 0) return false;
        if (!(await this.isInitialized()) || this.#identity === null) return false;

        const salt = Buffer.from(this.#identity.saltHex, 'hex');
        const expected = Buffer.from(this.#identity.hashHex, 'hex');
        const derived = scryptSync(passphrase, salt, expected.length, SCRYPT_OPTIONS);
        const ok = derived.length === expected.length && timingSafeEqual(derived, expected);

        this.#auditLog?.record({
            actor: 'security:auth',
            action: 'identity:verify',
            resource: IDENTITY_RECORD_ID,
            outcome: ok ? 'success' : 'denied'
        });

        return ok;
    }

    grantScopes(actor: string, scopes: readonly AuthScope[]): void {
        const cleanActor = actor.trim();
        if (!cleanActor) throw new TypeError('Actor must be a non-empty string.');
        const normalized = normalizeScopes(scopes);
        let set = this.#actorScopes.get(cleanActor);
        if (!set) {
            set = new Set<AuthScope>();
            this.#actorScopes.set(cleanActor, set);
        }
        for (const scope of normalized) set.add(scope);
    }

    revokeScopes(actor: string, scopes: readonly AuthScope[]): void {
        const set = this.#actorScopes.get(actor.trim());
        if (!set) return;
        for (const scope of scopes) set.delete(scope);
    }

    hasScope(actor: string | ActorIdentity | AuthTokenClaims, requiredScope: AuthScope): boolean {
        if (!SCOPE_SET.has(requiredScope)) return false;
        if (typeof actor === 'string') {
            const set = this.#actorScopes.get(actor.trim());
            return set !== undefined && (set.has('admin') || set.has(requiredScope));
        }
        return Array.isArray(actor.scopes) && (actor.scopes.includes('admin') || actor.scopes.includes(requiredScope));
    }

    issueToken(
        actor: string,
        scopes: readonly AuthScope[] = ['read'],
        ttlMs = this.#defaultTtlMs
    ): string {
        if (typeof actor !== 'string' || actor.trim().length === 0) {
            throw new TypeError('Token actor must be a non-empty string.');
        }
        if (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs)) {
            throw new TypeError('Token ttlMs must be a finite number.');
        }

        const cleanActor = actor.trim();
        const normalizedScopes = normalizeScopes(scopes);
        const iat = this.#now();
        const claims: AuthTokenClaims = {
            sub: cleanActor,
            actor: cleanActor,
            scopes: normalizedScopes,
            iat,
            exp: iat + ttlMs,
            jti: randomUUID()
        };

        const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'AURELIAN' }), 'utf8').toString('base64url');
        const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
        const signingInput = `${headerB64}.${payloadB64}`;
        const sigB64 = createHmac('sha256', this.#hmacSecret).update(signingInput).digest('base64url');

        this.#auditLog?.record({
            actor: cleanActor,
            action: 'token:issue',
            resource: claims.jti,
            outcome: 'success',
            details: { scopes: normalizedScopes, exp: claims.exp }
        });

        return `${signingInput}.${sigB64}`;
    }

    verifyToken(token: string): TokenVerificationResult {
        if (typeof token !== 'string' || token.length === 0) {
            return { valid: false, reason: 'Token must be a non-empty string.' };
        }
        const parts = token.split('.');
        if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
            return { valid: false, reason: 'Malformed token format.' };
        }

        const [headerB64, payloadB64, sigB64] = parts;
        const expectedSig = createHmac('sha256', this.#hmacSecret)
            .update(`${headerB64}.${payloadB64}`)
            .digest();

        let actualSig: Buffer;
        try {
            actualSig = Buffer.from(sigB64, 'base64url');
        } catch {
            return { valid: false, reason: 'Invalid token signature encoding.' };
        }

        if (actualSig.length !== expectedSig.length || !timingSafeEqual(actualSig, expectedSig)) {
            return { valid: false, reason: 'Invalid token signature.' };
        }

        try {
            const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
                alg?: unknown;
                typ?: unknown;
            };
            if (header?.alg !== 'HS256' || header?.typ !== 'AURELIAN') {
                return { valid: false, reason: 'Unsupported token header.' };
            }

            const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AuthTokenClaims;
            if (
                !claims ||
                typeof claims.actor !== 'string' ||
                claims.actor.trim().length === 0 ||
                !Array.isArray(claims.scopes) ||
                !claims.scopes.every(s => typeof s === 'string' && SCOPE_SET.has(s)) ||
                typeof claims.exp !== 'number' ||
                !Number.isFinite(claims.exp)
            ) {
                return { valid: false, reason: 'Malformed token claims.' };
            }

            if (this.#now() >= claims.exp) {
                return { valid: false, reason: 'Token expired.' };
            }

            return { valid: true, claims };
        } catch {
            return { valid: false, reason: 'Corrupted token payload.' };
        }
    }

    authorize(token: string | undefined, requiredScope: AuthScope): TokenVerificationResult {
        if (token !== undefined && token.length > 0) {
            const verified = this.verifyToken(token);
            if (!verified.valid || !verified.claims) {
                this.#auditLog?.record({
                    actor: 'anonymous',
                    action: 'auth:authorize',
                    resource: requiredScope,
                    outcome: 'denied',
                    details: { reason: verified.reason }
                });
                return verified;
            }
            if (!this.hasScope(verified.claims, requiredScope)) {
                this.#auditLog?.record({
                    actor: verified.claims.actor,
                    action: 'auth:authorize',
                    resource: requiredScope,
                    outcome: 'denied',
                    details: { reason: 'insufficient-scope', actorScopes: verified.claims.scopes }
                });
                return { valid: false, reason: `Missing required scope "${requiredScope}".` };
            }
            return verified;
        }

        if (this.#authMode === 'open-local') {
            const now = this.#now();
            return {
                valid: true,
                claims: {
                    sub: 'local',
                    actor: 'local',
                    scopes: [...AUTH_SCOPES],
                    iat: now,
                    exp: now + this.#defaultTtlMs,
                    jti: 'open-local'
                }
            };
        }

        this.#auditLog?.record({
            actor: 'anonymous',
            action: 'auth:authorize',
            resource: requiredScope,
            outcome: 'denied',
            details: { reason: 'missing-token' }
        });
        return { valid: false, reason: 'Authentication token required.' };
    }
}

export class PermissionGuard {
    readonly #auth: AuthManager;

    constructor(auth: AuthManager) {
        this.#auth = auth;
    }

    require(token: string | undefined, requiredScope: AuthScope): AuthTokenClaims {
        if (token !== undefined && token.length > 0) {
            const verified = this.#auth.verifyToken(token);
            if (!verified.valid || !verified.claims) {
                throw new UnauthorizedError(verified.reason ?? 'Invalid authentication token.');
            }
            if (!this.#auth.hasScope(verified.claims, requiredScope)) {
                throw new ForbiddenError(requiredScope);
            }
            return verified.claims;
        }

        const res = this.#auth.authorize(undefined, requiredScope);
        if (!res.valid || !res.claims) {
            throw new UnauthorizedError(res.reason ?? 'Authentication token required.');
        }
        return res.claims;
    }
}
