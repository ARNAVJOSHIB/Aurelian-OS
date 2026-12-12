// src/app/main.ts
//
// Local executable entry point for AURELIAN OS.
// Boots AurelianRuntime (SQLite local-first by default) and starts the local presentation server.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import process from 'node:process';

import { AurelianRuntime } from '../interaction/AurelianRuntime.ts';
import { AurelianHttpServer } from '../interaction/HttpServer.ts';
import { CrashReporter } from '../platform/CrashReporter.ts';

async function main(): Promise<void> {
    const here = dirname(fileURLToPath(import.meta.url));
    const siblingWeb = resolve(here, '..', 'web');
    const webRoot = existsSync(siblingWeb) ? siblingWeb : resolve(here, '..', '..', 'src', 'web');
    const port = Number(process.env['PORT'] ?? '4100');
    const dbPath =
        process.env['AURELIAN_DB'] ?? resolve(here, '..', '..', '.aurelian', 'aurelian.db');

    const authPassphrase = process.env['AURELIAN_AUTH_PASSPHRASE'] ?? undefined;
    const authMode = (process.env['AURELIAN_AUTH_MODE'] as 'open-local' | 'token-required') ?? 'open-local';

    const runtime = new AurelianRuntime({
        dbPath,
        authPassphrase,
        authMode
    });
    await runtime.boot();

    const crashReporter = new CrashReporter({
        crashDir: resolve(here, '..', '..', '.aurelian', 'crashes')
    });
    const detachCrashReporter = crashReporter.attachTo(runtime.kernel.failures);

    const server = new AurelianHttpServer({
        runtime,
        webRoot,
        host: '127.0.0.1',
        port: Number.isFinite(port) ? port : 4100
    });
    const addr = await server.start();

    console.log(`AURELIAN OS listening at ${addr.url}`);
    console.log(
        `Kernel state: ${runtime.kernel.state} | Storage: ${runtime.storageService.mode} | ` +
        `Services: ${runtime.kernel.services.size} | Engines: ${runtime.kernel.registry.size}`
    );

    const close = async (): Promise<void> => {
        await server.stop();
        runtime.disposeListeners();
        await runtime.shutdown();
        detachCrashReporter();
        process.exit(0);
    };

    process.once('SIGINT', () => {
        void close();
    });
    process.once('SIGTERM', () => {
        void close();
    });
}

main().catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
});