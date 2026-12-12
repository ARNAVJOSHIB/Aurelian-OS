// tools/install-desktop.mjs
//
// Zero-dependency desktop launcher & .aurelian file-association generator (Phase 13/16).
// Emits platform launchers (.cmd, .sh, .desktop) and HKCU/XDG association manifests
// into .aurelian/desktop/ (supports --dry-run).
//
// Run: node tools/install-desktop.mjs [--dry-run] [--out <dir>] [--port <n>]

import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
    detectHostCapabilities,
    generateFileAssociationManifest,
    generateLauncherScript
} from '../src/platform/desktop.ts';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function installDesktop(options = {}) {
    const projectRoot = resolve(options.projectRoot ?? DEFAULT_ROOT);
    const outDir = resolve(projectRoot, options.outDir ?? join('.aurelian', 'desktop'));
    const dryRun = Boolean(options.dryRun);
    const port = options.port ?? 4100;
    const platform = options.platform ?? process.platform;

    const capabilities = detectHostCapabilities();
    const launchers = generateLauncherScript({
        projectRoot,
        port,
        platform,
        entryScript: options.entryScript ?? 'src/app/main.ts'
    });

    const primaryLauncherPath = join(outDir, launchers.primary.filename);
    const associations = generateFileAssociationManifest({
        launcherPath: primaryLauncherPath
    });

    const artifacts = [
        launchers.windowsCmd,
        launchers.posixSh,
        launchers.linuxDesktop,
        associations.windowsReg,
        associations.xdgMimeXml
    ];

    const writtenPaths = artifacts.map(item => join(outDir, item.filename));

    if (!dryRun) {
        mkdirSync(outDir, { recursive: true });
        for (const item of artifacts) {
            const target = join(outDir, item.filename);
            writeFileSync(target, item.content, 'utf8');
            if (item.filename.endsWith('.sh') && process.platform !== 'win32') {
                chmodSync(target, 0o755);
            }
        }
    }

    return {
        dryRun,
        outDir,
        capabilities,
        primaryLauncher: primaryLauncherPath,
        artifacts: artifacts.map((item, idx) => ({
            filename: item.filename,
            path: writtenPaths[idx],
            bytes: Buffer.byteLength(item.content, 'utf8')
        }))
    };
}

function parseArgs(argv) {
    const opts = { dryRun: false };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--dry-run') opts.dryRun = true;
        else if (arg === '--out' && argv[i + 1]) opts.outDir = argv[++i];
        else if (arg === '--root' && argv[i + 1]) opts.projectRoot = argv[++i];
        else if (arg === '--entry' && argv[i + 1]) opts.entryScript = argv[++i];
        else if (arg === '--platform' && argv[i + 1]) opts.platform = argv[++i];
        else if (arg === '--port' && argv[i + 1]) opts.port = Number(argv[++i]);
    }
    return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const opts = parseArgs(process.argv.slice(2));
        const res = installDesktop(opts);
        console.log(
            `Host: ${res.capabilities.platform}/${res.capabilities.arch} Node ${res.capabilities.nodeVersion} ` +
                `(native-runtime=${res.capabilities.supportsNodeNativeRuntime})`
        );
        for (const item of res.artifacts) {
            console.log(`  ${res.dryRun ? '[dry-run]' : '[written]'} ${item.path} (${item.bytes} B)`);
        }
        if (!res.dryRun) {
            console.log(
                res.capabilities.platform === 'win32'
                    ? `Import file associations: reg import "${join(res.outDir, 'aurelian-file-associations.reg')}"`
                    : `Install MIME type: xdg-mime install "${join(res.outDir, 'aurelian-vault-mime.xml')}"`
            );
        }
    } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
    }
}
