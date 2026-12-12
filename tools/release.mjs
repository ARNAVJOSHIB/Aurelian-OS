// tools/release.mjs
//
// Zero-dependency release manifest builder and verifier (Phase 16, ADR-004).
// Collects dist/, src/web/, and package.json, generates an HMAC-SHA256 signed
// release manifest, and verifies artifact integrity on disk.
//
// Run: node tools/release.mjs [--dry-run] [--root <dir>] [--out <file>] [--channel <name>] [--secret <key>]

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
    createSignedReleaseManifest,
    verifySignedReleaseManifest
} from '../src/platform/desktop.ts';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_DEV_KEY = 'aurelian-local-dev-manifest-key';

function walkFiles(dir, rootDir, out) {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    );
    for (const entry of entries) {
        if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db') continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(full, rootDir, out);
        } else if (entry.isFile()) {
            out.push(relative(rootDir, full).replace(/\\/g, '/'));
        }
    }
}

export function collectReleaseFiles(rootDir = DEFAULT_ROOT) {
    const root = resolve(rootDir);
    const distDir = join(root, 'dist');
    const webDir = join(root, 'src', 'web');
    const pkgPath = join(root, 'package.json');

    if (!existsSync(distDir)) {
        throw new Error('dist/ directory not found. Run "npm run build" before releasing.');
    }
    if (!existsSync(webDir)) {
        throw new Error('src/web/ directory not found.');
    }
    if (!existsSync(pkgPath)) {
        throw new Error('package.json not found.');
    }

    const files = [];
    walkFiles(distDir, root, files);
    walkFiles(webDir, root, files);
    files.push('package.json');

    return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function buildRelease(options = {}) {
    const rootDir = resolve(options.rootDir ?? DEFAULT_ROOT);
    const dryRun = Boolean(options.dryRun);
    const channel = options.channel ?? 'local';
    const pkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));
    const version = options.version ?? String(pkg.version ?? '0.0.0');
    const secret =
        options.secret ?? process.env['AURELIAN_RELEASE_SECRET'] ?? LOCAL_DEV_KEY;

    const files = collectReleaseFiles(rootDir);
    const manifest = createSignedReleaseManifest(files, secret, {
        baseDir: rootDir,
        version,
        channel,
        createdAt: options.createdAt
    });

    const verification = verifySignedReleaseManifest(manifest, files, secret, {
        baseDir: rootDir
    });
    if (!verification.valid) {
        throw new Error(`Release manifest self-verification failed: ${verification.reason}`);
    }

    const totalBytes = files.reduce(
        (sum, rel) => sum + statSync(join(rootDir, rel)).size,
        0
    );

    const outputPath = resolve(
        rootDir,
        options.outPath ?? join('.aurelian', 'releases', `release-manifest-${version}.json`)
    );

    if (!dryRun) {
        mkdirSync(dirname(outputPath), { recursive: true });
        writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    }

    return {
        manifest,
        verification,
        outputPath,
        dryRun,
        usedDefaultSecret: secret === LOCAL_DEV_KEY,
        fileCount: files.length,
        totalBytes
    };
}

function parseArgs(argv) {
    const opts = { dryRun: false };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--dry-run') opts.dryRun = true;
        else if (arg === '--root' && argv[i + 1]) opts.rootDir = argv[++i];
        else if (arg === '--out' && argv[i + 1]) opts.outPath = argv[++i];
        else if (arg === '--channel' && argv[i + 1]) opts.channel = argv[++i];
        else if (arg === '--secret' && argv[i + 1]) opts.secret = argv[++i];
    }
    return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const opts = parseArgs(process.argv.slice(2));
        const res = buildRelease(opts);
        if (res.usedDefaultSecret) {
            console.log(
                'Note: using local development HMAC key (pass --secret or set AURELIAN_RELEASE_SECRET for production).'
            );
        }
        console.log(
            `Release manifest v${res.manifest.version} (${res.manifest.channel}): ` +
                `${res.fileCount} files, ${res.totalBytes} bytes, verified=${res.verification.valid}`
        );
        console.log(
            res.dryRun
                ? `Dry-run complete (no file written; target would be ${res.outputPath}).`
                : `Wrote ${res.outputPath}`
        );
    } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
    }
}
