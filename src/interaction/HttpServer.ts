// src/interaction/HttpServer.ts
//
// Zero-dependency local HTTP + SSE presentation host (ADR-004, ADR-006).
// Bridges src/web/ to AurelianRuntime without embedding domain logic.

import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';

import type { AurelianRuntime } from './AurelianRuntime.ts';
import type { RegisterObservationInput } from '../engines/agency/types.ts';
import type { CommandPriority } from '../kernel/interfaces/index.ts';
import type { PromptContextSection } from '../ai/PromptAssembler.ts';
import type { DatabaseBackupSnapshot } from '../storage/security/BackupService.ts';
import type { EncryptedEnvelope } from '../storage/security/CryptoVault.ts';
import type { PluginManifest } from '../plugins/PluginPlatform.ts';
import type { AuthMode, AuthScope } from '../security/AuthManager.ts';

const MAX_BODY_BYTES = 256 * 1024;

const MIME_TYPES: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8'
};

export interface HttpServerOptions {
    runtime: AurelianRuntime;
    webRoot: string;
    host?: string;
    port?: number;
}

export class AurelianHttpServer {
    readonly #runtime: AurelianRuntime;
    readonly #webRoot: string;
    readonly #host: string;
    readonly #port: number;
    readonly #sseClients = new Set<ServerResponse>();
    #server: Server | null = null;
    #eventUnsub: (() => void) | null = null;

    constructor(options: HttpServerOptions) {
        this.#runtime = options.runtime;
        this.#webRoot = resolve(options.webRoot);
        this.#host = options.host ?? '127.0.0.1';
        this.#port = options.port ?? 4100;
    }

    async start(): Promise<{ url: string; host: string; port: number }> {
        if (this.#server !== null) {
            const addr = this.#server.address() as AddressInfo;
            return {
                url: `http://${this.#host}:${addr.port}`,
                host: this.#host,
                port: addr.port
            };
        }

        this.#server = createServer((req, res) => {
            void this.#handleRequest(req, res);
        });

        this.#eventUnsub = this.#runtime.onEvent(event => {
            const chunk = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
            for (const client of this.#sseClients) {
                if (!client.writableEnded) {
                    client.write(chunk);
                }
            }
        });

        await new Promise<void>((resolveReady, rejectReady) => {
            this.#server!.once('error', rejectReady);
            this.#server!.listen(this.#port, this.#host, () => {
                this.#server!.off('error', rejectReady);
                resolveReady();
            });
        });

        const addr = this.#server.address() as AddressInfo;
        return {
            url: `http://${this.#host}:${addr.port}`,
            host: this.#host,
            port: addr.port
        };
    }

    async stop(): Promise<void> {
        if (this.#eventUnsub !== null) {
            this.#eventUnsub();
            this.#eventUnsub = null;
        }
        for (const client of this.#sseClients) {
            if (!client.writableEnded) {
                client.end();
            }
        }
        this.#sseClients.clear();

        if (this.#server === null) return;
        const srv = this.#server;
        this.#server = null;

        await new Promise<void>((resolveClose, rejectClose) => {
            srv.close(err => {
                if (err) rejectClose(err);
                else resolveClose();
            });
        });
    }

    async #handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const method = req.method ?? 'GET';
        const url = new URL(req.url ?? '/', `http://${this.#host}`);
        const pathname = url.pathname;

        try {
            // Health & snapshot
            if (method === 'GET' && pathname === '/api/snapshot') {
                const snapshot = await this.#runtime.getDashboardSnapshot();
                this.#sendJson(res, 200, snapshot);
                return;
            }

            if (method === 'GET' && pathname === '/api/events') {
                this.#handleSse(req, res);
                return;
            }

            // Auth & permissions
            if (method === 'POST' && pathname === '/api/auth/enroll') {
                await this.#handleAuthEnroll(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/auth/verify') {
                await this.#handleAuthVerify(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/auth/token') {
                await this.#handleAuthToken(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/auth/scope') {
                await this.#handleAuthScope(req, res);
                return;
            }

            // Intent & Query
            if (method === 'POST' && pathname === '/api/intent') {
                await this.#handleIntent(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/query') {
                await this.#handleQuery(req, res);
                return;
            }

            // Kernel policy
            if (method === 'POST' && pathname === '/api/kernel/policy') {
                await this.#handlePolicy(req, res);
                return;
            }

            // Backup / Restore
            if (method === 'POST' && pathname === '/api/backup') {
                await this.#handleBackup(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/restore') {
                await this.#handleRestore(req, res);
                return;
            }

            // AI
            if (method === 'POST' && pathname === '/api/ai/synthesize') {
                await this.#handleAiSynthesize(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/ai/council') {
                await this.#handleAiCouncil(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/ai/eval') {
                await this.#handleAiEval(req, res);
                return;
            }

            // Plugins
            if (method === 'POST' && pathname === '/api/plugins/install') {
                await this.#handlePluginInstall(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/plugins/unload') {
                await this.#handlePluginUnload(req, res);
                return;
            }
            if (method === 'GET' && pathname === '/api/plugins/list') {
                await this.#handlePluginList(req, res);
                return;
            }
            if (method === 'GET' && pathname === '/api/plugins/catalog') {
                await this.#handlePluginCatalog(req, res);
                return;
            }

            // Sync
            if (method === 'POST' && pathname === '/api/sync/push') {
                await this.#handleSyncPush(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/sync/pull') {
                await this.#handleSyncPull(req, res);
                return;
            }
            if (method === 'POST' && pathname === '/api/sync/resolve') {
                await this.#handleSyncResolve(req, res);
                return;
            }
            if (method === 'GET' && pathname === '/api/sync/status') {
                await this.#handleSyncStatus(req, res);
                return;
            }

            // CLI passthrough
            if (method === 'POST' && pathname === '/api/cli') {
                await this.#handleCli(req, res);
                return;
            }

            // Landing page (Steampunk Vitoriano)
            if (method === 'GET' && pathname === '/landing') {
                await this.#serveLandingPage(res);
                return;
            }

            // Static assets
            if (method === 'GET') {
                await this.#serveStatic(pathname, res);
                return;
            }

            this.#sendJson(res, 405, { error: `Method ${method} not allowed.` });
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Internal server error';
            const status = message.includes('too large') ? 413 : 400;
            this.#sendJson(res, status, { error: message });
        }
    }

    #handleSse(req: IncomingMessage, res: ServerResponse): void {
        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive'
        });
        res.write(': connected\n\n');
        this.#sseClients.add(res);

        req.on('close', () => {
            this.#sseClients.delete(res);
        });
    }

    async #handleIntent(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = await this.#readJsonBody(req);
        if (body === null || typeof body !== 'object') {
            this.#sendJson(res, 400, { error: 'Request body must be a JSON object.' });
            return;
        }
        const raw = body as Record<string, unknown>;
        const type = raw['type'];
        if (typeof type !== 'string' || type.trim().length === 0) {
            this.#sendJson(res, 400, { error: 'Intent requires a non-empty string "type".' });
            return;
        }

        if (type === 'SubmitObservation') {
            const out = await this.#runtime.submitObservationIntent(
                raw['payload'] as RegisterObservationInput,
                'interaction:http'
            );
            const ok =
                out.observationResult.success &&
                (out.assessmentResult === null || out.assessmentResult.success);
            this.#sendJson(res, ok ? 200 : 400, {
                success: ok,
                observation: this.#serializeCommandResult(out.observationResult),
                assessment: out.assessmentResult
                    ? this.#serializeCommandResult(out.assessmentResult)
                    : null,
                error: out.observationResult.error?.message ?? out.assessmentResult?.error?.message
            });
            return;
        }

        const result = await this.#runtime.dispatchIntent(type, raw['payload'] ?? {}, {
            source: 'interaction:http',
            priority: raw['priority'] as CommandPriority | undefined
        });
        this.#sendJson(res, result.success ? 200 : 400, this.#serializeCommandResult(result));
    }

    async #handleQuery(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = await this.#readJsonBody(req);
        if (body === null || typeof body !== 'object') {
            this.#sendJson(res, 400, { error: 'Request body must be a JSON object.' });
            return;
        }
        const raw = body as Record<string, unknown>;
        if (typeof raw['type'] !== 'string' || raw['type'].trim().length === 0) {
            this.#sendJson(res, 400, { error: 'Query requires a non-empty string "type".' });
            return;
        }

        const result = await this.#runtime.query(raw['type'], raw['payload'] ?? {}, 'interaction:http');
        this.#sendJson(res, result.success ? 200 : 400, {
            success: result.success,
            output: result.output,
            error: result.error?.message
        });
    }

    async #handlePolicy(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        this.#runtime.kernel.setAttentionPolicy({
            deferBackground: Boolean(body?.['deferBackground'])
        });
        this.#sendJson(res, 200, { policy: this.#runtime.kernel.getAttentionPolicy() });
    }

    async #handleBackup(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const manager = this.#runtime.storageService.manager;
        if (!manager) {
            this.#sendJson(res, 400, { error: 'Backup is available only when SQLite storage is active.' });
            return;
        }
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const passphrase = typeof body?.['passphrase'] === 'string' ? body['passphrase'] : '';
        if (passphrase.length > 0) {
            const encrypted = this.#runtime.storageService.backup.exportEncrypted(manager, passphrase);
            this.#sendJson(res, 200, { encrypted: true, backup: encrypted });
            return;
        }
        const snapshot = this.#runtime.storageService.backup.exportSnapshot(manager);
        this.#sendJson(res, 200, { encrypted: false, backup: snapshot });
    }

    async #handleRestore(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const manager = this.#runtime.storageService.manager;
        if (!manager) {
            this.#sendJson(res, 400, { error: 'Restore is available only when SQLite storage is active.' });
            return;
        }
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const backup = body?.['backup'];
        if (!backup || typeof backup !== 'object') {
            this.#sendJson(res, 400, { error: 'Restore requires a backup payload.' });
            return;
        }
        const passphrase = typeof body?.['passphrase'] === 'string' ? body['passphrase'] : '';
        if ((backup as { format?: string }).format === 'aurelian-aes-256-gcm-v1') {
            this.#runtime.storageService.backup.restoreEncrypted(
                manager,
                backup as EncryptedEnvelope,
                passphrase
            );
        } else {
            this.#runtime.storageService.backup.restoreSnapshot(
                manager,
                backup as DatabaseBackupSnapshot
            );
        }
        this.#sendJson(res, 200, { success: true });
    }

    async #handleAiSynthesize(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const purpose = typeof body?.['purpose'] === 'string' && body['purpose'].trim()
            ? body['purpose'].trim()
            : 'cognitive-summary';
        const contextText = typeof body?.['text'] === 'string' ? body['text'] : '';
        const result = await this.#runtime.aiService.provider.complete({
            purpose,
            messages: [{ role: 'context', content: contextText }]
        });
        this.#sendJson(res, 200, result);
    }

    async #handleAiCouncil(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const purpose = typeof body?.['purpose'] === 'string' ? body['purpose'] : 'council-deliberation';
        const observed = Array.isArray(body?.['observed']) ? body['observed'] as string[] : [];
        const inferred = Array.isArray(body?.['inferred']) ? body['inferred'] as string[] : [];
        const hypothesis = Array.isArray(body?.['hypothesis']) ? body['hypothesis'] as string[] : [];
        const recommendations = Array.isArray(body?.['recommendations']) ? body['recommendations'] as string[] : [];

        const sections: PromptContextSection[] = [];
        for (const [label, items] of [
            ['Observed', observed],
            ['Inferred', inferred],
            ['Hypothesis', hypothesis],
            ['Recommendation', recommendations]
        ] as const) {
            for (const item of items) {
                sections.push({ label, source: 'interaction:http', content: item });
            }
        }

        const result = await this.#runtime.aiService.council.deliberate({
            topic: purpose,
            purpose,
            sections
        });
        this.#sendJson(res, 200, result);
    }

    async #handleAiEval(_req: IncomingMessage, res: ServerResponse): Promise<void> {
        const { runAiEvalSuite } = await import('../ai/eval.ts');
        const provider = this.#runtime.aiService.provider;
        const result = await runAiEvalSuite(provider);
        this.#sendJson(res, 200, result);
    }

    async #handleAuthEnroll(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const passphrase = typeof body?.['passphrase'] === 'string' ? body['passphrase'] : '';
        const mode = (typeof body?.['mode'] === 'string' ? body['mode'] : 'open-local') as AuthMode;
        if (passphrase.length < 8) {
            this.#sendJson(res, 400, { error: 'Passphrase must be at least 8 characters.' });
            return;
        }
        try {
            this.#runtime.authManager.setAuthMode(mode);
            await this.#runtime.authManager.enroll(passphrase);
            this.#runtime.auditLog.record({
                actor: 'local',
                action: 'enroll',
                resource: 'auth',
                outcome: 'success',
                details: { mode: this.#runtime.authManager.authMode }
            });
            this.#sendJson(res, 200, { success: true, mode: this.#runtime.authManager.authMode });
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Enrollment failed' });
        }
    }

    async #handleAuthVerify(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const passphrase = typeof body?.['passphrase'] === 'string' ? body['passphrase'] : '';
        const ok = await this.#runtime.authManager.verifyPassphrase(passphrase);
        this.#runtime.auditLog.record({
            actor: 'local',
            action: 'verify',
            resource: 'auth',
            outcome: ok ? 'success' : 'failure',
            details: {}
        });
        this.#sendJson(res, ok ? 200 : 401, { success: ok });
    }

    async #handleAuthToken(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const scopes = Array.isArray(body?.['scopes']) ? body['scopes'] as string[] : ['read'];
        const ttlMs = typeof body?.['ttlMs'] === 'number' ? body['ttlMs'] : 3600000;
        try {
            const token = await this.#runtime.authManager.issueToken('local', scopes as AuthScope[], ttlMs);
            this.#runtime.auditLog.record({
                actor: 'local',
                action: 'issue_token',
                resource: 'auth',
                outcome: 'success',
                details: { scopes, ttlMs }
            });
            this.#sendJson(res, 200, { token });
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Token issuance failed' });
        }
    }

    async #handleAuthScope(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const token = typeof body?.['token'] === 'string' ? body['token'] : '';
        const requiredScope = typeof body?.['scope'] === 'string' ? body['scope'] : 'read';
        const claims = await this.#runtime.authManager.verifyToken(token);
        if (!claims.valid || !claims.claims) {
            this.#sendJson(res, 401, { allowed: false, error: 'Invalid token' });
            return;
        }
        const hasScope = this.#runtime.authManager.hasScope(claims.claims.sub, requiredScope as AuthScope);
        this.#runtime.auditLog.record({
            actor: claims.claims.sub,
            action: 'check_scope',
            resource: 'auth',
            outcome: hasScope ? 'success' : 'denied',
            details: { requiredScope }
        });
        this.#sendJson(res, hasScope ? 200 : 403, { allowed: hasScope });
    }

    async #handlePluginInstall(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const manifest = body?.['manifest'];
        const sourceCode = typeof body?.['sourceCode'] === 'string' ? body['sourceCode'] : undefined;
        if (!manifest || typeof manifest !== 'object') {
            this.#sendJson(res, 400, { error: 'Plugin install requires a manifest object.' });
            return;
        }
        try {
            const { definePlugin } = await import('../plugins/PluginPlatform.ts');
            const plugin = definePlugin(manifest as PluginManifest, async () => ({}), sourceCode);
            await this.#runtime.pluginManager.load(plugin);
            this.#runtime.auditLog.record({
                actor: 'local',
                action: 'install_plugin',
                resource: 'plugin',
                outcome: 'success',
                details: { pluginId: (manifest as PluginManifest).id }
            });
            this.#sendJson(res, 200, { success: true, pluginId: (manifest as PluginManifest).id });
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Plugin install failed' });
        }
    }

    async #handlePluginUnload(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const pluginId = typeof body?.['pluginId'] === 'string' ? body['pluginId'] : '';
        if (!pluginId) {
            this.#sendJson(res, 400, { error: 'Plugin unload requires pluginId.' });
            return;
        }
        try {
            await this.#runtime.pluginManager.unload(pluginId);
            this.#runtime.auditLog.record({
                actor: 'local',
                action: 'unload_plugin',
                resource: 'plugin',
                outcome: 'success',
                details: { pluginId }
            });
            this.#sendJson(res, 200, { success: true });
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Plugin unload failed' });
        }
    }

    async #handlePluginList(_req: IncomingMessage, res: ServerResponse): Promise<void> {
        const result = this.#runtime.pluginManager.listLoaded();
        this.#sendJson(res, 200, { plugins: result });
    }

    async #handlePluginCatalog(_req: IncomingMessage, res: ServerResponse): Promise<void> {
        const result = this.#runtime.pluginManager.marketplace.listCatalog();
        this.#sendJson(res, 200, { catalog: result });
    }

    async #handleSyncPush(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const peerId = typeof body?.['peerId'] === 'string' ? body['peerId'] : '';
        if (!peerId) {
            this.#sendJson(res, 400, { error: 'Sync push requires peerId.' });
            return;
        }
        try {
            // Create a minimal peer implementation for HTTP push
            const peer = {
                deviceId: peerId,
                applyRemoteDeltas: async (deltas: readonly any[]) => {
                    return await this.#runtime.syncService.applyRemoteDeltas(deltas, peerId);
                }
            };
            const result = await this.#runtime.syncService.pushToPeer(peer);
            this.#sendJson(res, 200, result);
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Sync push failed' });
        }
    }

    async #handleSyncPull(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const peerId = typeof body?.['peerId'] === 'string' ? body['peerId'] : '';
        if (!peerId) {
            this.#sendJson(res, 400, { error: 'Sync pull requires peerId.' });
            return;
        }
        try {
            // For HTTP pull, we just return the deltas since last watermark
            const sinceSeq = this.#runtime.syncService.getPeerWatermark(peerId);
            const batch = await this.#runtime.syncService.collectDeltasSince(sinceSeq, peerId);
            this.#sendJson(res, 200, batch);
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Sync pull failed' });
        }
    }

    async #handleSyncResolve(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const conflictId = typeof body?.['conflictId'] === 'string' ? body['conflictId'] : '';
        const winner = typeof body?.['winner'] === 'string' ? body['winner'] : '';
        const merged = body?.['merged'] !== null && typeof body?.['merged'] === 'object'
            ? body['merged'] as Record<string, unknown>
            : undefined;
        if (!conflictId || !['local', 'remote', 'merged'].includes(winner)) {
            this.#sendJson(res, 400, { error: 'Conflict resolution requires conflictId and winner (local|remote|merged).' });
            return;
        }
        try {
            await this.#runtime.syncService.resolveConflict(conflictId, winner as 'local' | 'remote' | 'merged', merged);
            this.#sendJson(res, 200, { success: true });
        } catch (err) {
            this.#sendJson(res, 400, { error: err instanceof Error ? err.message : 'Conflict resolution failed' });
        }
    }

    async #handleSyncStatus(_req: IncomingMessage, res: ServerResponse): Promise<void> {
        const result = {
            deviceId: this.#runtime.syncService.deviceId,
            currentHlc: this.#runtime.syncService.currentHlc,
            conflictPolicy: this.#runtime.syncService.conflictPolicy,
            peerWatermarks: Object.fromEntries(
                Array.from({ length: 0 }).map((_, i) => [`peer-${i}`, 0])
            ),
            outboxPending: (await this.#runtime.syncService.listOutbox(false)).length
        };
        this.#sendJson(res, 200, result);
    }

    async #handleCli(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const body = (await this.#readJsonBody(req)) as Record<string, unknown>;
        const argv = Array.isArray(body?.['argv']) ? body['argv'] as string[] : [];
        const { runCli } = await import('../cli/aurelian.ts');
        const output: string[] = [];
        const io = {
            stdout: (line: string) => { output.push(line); },
            stderr: (line: string) => { output.push(line); }
        };
        await runCli(argv, io);
        this.#sendJson(res, 200, { output: output.join('') });
    }

    async #serveStatic(pathname: string, res: ServerResponse): Promise<void> {
        const cleanRel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
        const candidate = resolve(join(this.#webRoot, cleanRel));
        const rootPrefix = this.#webRoot.endsWith(sep) ? this.#webRoot : `${this.#webRoot}${sep}`;

        if (candidate !== this.#webRoot && !candidate.startsWith(rootPrefix)) {
            this.#sendJson(res, 403, { error: 'Forbidden path.' });
            return;
        }

        try {
            const content = await readFile(candidate);
            const mime = MIME_TYPES[extname(candidate)] ?? 'application/octet-stream';
            res.writeHead(200, {
                'Content-Type': mime,
                'Cache-Control': 'no-cache'
            });
            res.end(content);
        } catch {
            this.#sendJson(res, 404, { error: 'Not found.' });
        }
    }

    async #serveLandingPage(res: ServerResponse): Promise<void> {
        const landingPath = resolve(join(this.#webRoot, '..', '..', 'site', 'index.html'));
        try {
            const html = await readFile(landingPath, 'utf8');
            res.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-cache'
            });
            res.end(html);
        } catch {
            this.#sendJson(res, 404, { error: 'Landing page not found.' });
        }
    }

    async #readJsonBody(req: IncomingMessage): Promise<unknown> {
        const chunks: Buffer[] = [];
        let total = 0;

        for await (const chunk of req) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buf.length;
            if (total > MAX_BODY_BYTES) {
                throw new Error('Request body too large.');
            }
            chunks.push(buf);
        }

        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (text.length === 0) return {};
        return JSON.parse(text) as unknown;
    }

    #serializeCommandResult(result: {
        success: boolean;
        events: unknown[];
        output?: unknown;
        error?: Error;
    }): Record<string, unknown> {
        return {
            success: result.success,
            events: result.events,
            output: result.output,
            error: result.error?.message
        };
    }

    #sendJson(res: ServerResponse, status: number, payload: unknown): void {
        const json = JSON.stringify(payload);
        res.writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        res.end(json);
    }
}