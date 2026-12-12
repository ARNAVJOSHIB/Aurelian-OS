// src/platform/desktop.ts
//
// Zero-dependency Node-native desktop host adapters (Phase 13, ADR-004, ADR-008 §4).
// Provides host capability detection, launcher script generation (.cmd / .sh / .desktop),
// .aurelian file-association manifests (Windows HKCU .reg & XDG MIME XML), and
// HMAC-SHA256 signed release manifest creation & verification for auto-update integrity.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cpus, homedir, tmpdir, totalmem } from 'node:os';
import { resolve } from 'node:path';
import process from 'node:process';

export interface HostCapabilities {
    readonly platform: string;
    readonly arch: string;
    readonly nodeVersion: string;
    readonly nodeMajor: number;
    readonly supportsNodeNativeRuntime: boolean;
    readonly supportsNodeSqlite: boolean;
    readonly cpuCount: number;
    readonly totalMemoryBytes: number;
    readonly homeDir: string;
    readonly tempDir: string;
    readonly launcherTargets: readonly ['win32-cmd', 'posix-sh', 'xdg-desktop'];
    readonly fileAssociationTargets: readonly ['win32-reg-hkcu', 'xdg-mime-xml'];
    readonly pwaCapable: true;
    readonly nativeShellMode: 'zero-dep-node-host';
}

export interface LauncherScriptOptions {
    projectRoot: string;
    appName?: string;
    commandName?: string;
    entryScript?: string;
    nodeBinary?: string;
    port?: number;
    dbPath?: string;
    platform?: string;
}

export interface GeneratedArtifact {
    readonly filename: string;
    readonly content: string;
}

export interface GeneratedLauncherArtifacts {
    readonly platform: string;
    readonly windowsCmd: GeneratedArtifact;
    readonly posixSh: GeneratedArtifact;
    readonly linuxDesktop: GeneratedArtifact;
    readonly primary: GeneratedArtifact;
}

export interface FileAssociationOptions {
    launcherPath: string;
    appName?: string;
    extension?: string;
    mimeType?: string;
    progId?: string;
}

export interface FileAssociationManifest {
    readonly extension: string;
    readonly mimeType: string;
    readonly progId: string;
    readonly windowsReg: GeneratedArtifact;
    readonly xdgMimeXml: GeneratedArtifact;
}

export type ReleaseArtifactInput =
    | string
    | {
          readonly path: string;
          readonly content?: string | Uint8Array;
      };

export interface ReleaseArtifactEntry {
    readonly path: string;
    readonly sha256: string;
    readonly bytes: number;
}

export interface SignedReleaseManifest {
    readonly format: 'aurelian-release-manifest-v1';
    readonly version: string;
    readonly channel: string;
    readonly createdAt: number;
    readonly algorithm: 'hmac-sha256';
    readonly files: readonly ReleaseArtifactEntry[];
    readonly signature: string;
}

export interface ReleaseManifestOptions {
    baseDir?: string;
    version?: string;
    channel?: string;
    createdAt?: number;
}

export interface ReleaseVerificationResult {
    readonly valid: boolean;
    readonly reason?: string;
    readonly mismatchedFiles: string[];
    readonly missingFiles: string[];
    readonly extraFiles: string[];
}

function escapePosixSingleQuote(value: string): string {
    return `'${value.replace(/'/g, "'\\''")}'`;
}

function escapeBatchValue(value: string): string {
    return value.replace(/"/g, '').replace(/%/g, '%%');
}

function escapeRegString(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function escapeXmlText(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function normalizeManifestPath(filePath: string): string {
    return filePath.replace(/\\/g, '/').replace(/^\.\//, '');
}

function readArtifactBytes(
    item: ReleaseArtifactInput,
    baseDir: string
): { path: string; bytes: Buffer } {
    if (typeof item === 'string') {
        const cleanPath = normalizeManifestPath(item);
        return {
            path: cleanPath,
            bytes: readFileSync(resolve(baseDir, item))
        };
    }

    const cleanPath = normalizeManifestPath(item.path);
    if (item.content !== undefined) {
        const bytes =
            typeof item.content === 'string'
                ? Buffer.from(item.content, 'utf8')
                : Buffer.from(item.content);
        return { path: cleanPath, bytes };
    }

    return {
        path: cleanPath,
        bytes: readFileSync(resolve(baseDir, item.path))
    };
}

function canonicalManifestPayload(manifest: Omit<SignedReleaseManifest, 'signature'>): string {
    return JSON.stringify({
        format: manifest.format,
        version: manifest.version,
        channel: manifest.channel,
        createdAt: manifest.createdAt,
        algorithm: manifest.algorithm,
        files: manifest.files.map(entry => ({
            path: entry.path,
            sha256: entry.sha256,
            bytes: entry.bytes
        }))
    });
}

function assertNonEmptySecret(secret: string | Uint8Array): Buffer {
    const key = typeof secret === 'string' ? Buffer.from(secret, 'utf8') : Buffer.from(secret);
    if (key.length === 0) {
        throw new TypeError('Release manifest signing secret must not be empty.');
    }
    return key;
}

export function detectHostCapabilities(): HostCapabilities {
    const majorText = process.versions.node.split('.')[0] ?? '0';
    const nodeMajor = Number.parseInt(majorText, 10);
    const safeMajor = Number.isFinite(nodeMajor) ? nodeMajor : 0;

    return {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        nodeMajor: safeMajor,
        supportsNodeNativeRuntime: safeMajor >= 24,
        supportsNodeSqlite: safeMajor >= 22,
        cpuCount: cpus().length,
        totalMemoryBytes: totalmem(),
        homeDir: homedir(),
        tempDir: tmpdir(),
        launcherTargets: ['win32-cmd', 'posix-sh', 'xdg-desktop'],
        fileAssociationTargets: ['win32-reg-hkcu', 'xdg-mime-xml'],
        pwaCapable: true,
        nativeShellMode: 'zero-dep-node-host'
    };
}

export function generateLauncherScript(options: LauncherScriptOptions): GeneratedLauncherArtifacts {
    const root = resolve(options.projectRoot);
    const appName = options.appName ?? 'AURELIAN OS';
    const commandName = (options.commandName ?? 'aurelian-os').replace(/[^a-zA-Z0-9._-]/g, '-');
    const entryScript = options.entryScript ?? 'src/app/main.ts';
    const nodeBinary = options.nodeBinary ?? 'node';
    const port = options.port ?? 4100;
    const dbPath = options.dbPath ?? '.aurelian/aurelian.db';
    const platform = options.platform ?? process.platform;

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new RangeError('Launcher port must be an integer between 1 and 65535.');
    }

    const cmdContent = [
        '@echo off',
        'setlocal',
        `set "AURELIAN_ROOT=${escapeBatchValue(root)}"`,
        `if "%PORT%"=="" set "PORT=${port}"`,
        `if "%AURELIAN_DB%"=="" set "AURELIAN_DB=${escapeBatchValue(dbPath)}"`,
        'cd /d "%AURELIAN_ROOT%"',
        `"${escapeBatchValue(nodeBinary)}" --disable-warning=ExperimentalWarning "${escapeBatchValue(entryScript)}" %*`,
        ''
    ].join('\r\n');

    const shContent = [
        '#!/usr/bin/env sh',
        'set -eu',
        `AURELIAN_ROOT=${escapePosixSingleQuote(root)}`,
        `export PORT="\${PORT:-${port}}"`,
        `export AURELIAN_DB="\${AURELIAN_DB:-${dbPath.replace(/"/g, '\\"')}}"`,
        'cd "$AURELIAN_ROOT"',
        `exec ${escapePosixSingleQuote(nodeBinary)} --disable-warning=ExperimentalWarning ${escapePosixSingleQuote(entryScript)} "$@"`,
        ''
    ].join('\n');

    const posixLauncher = `${root.replace(/\\/g, '/')}/.aurelian/desktop/${commandName}.sh`;
    const desktopContent = [
        '[Desktop Entry]',
        'Type=Application',
        `Name=${appName}`,
        'Comment=Local-First Cognitive Operating System',
        `Exec="${posixLauncher}" %f`,
        'Terminal=true',
        'Categories=Utility;Office;',
        'MimeType=application/x-aurelian-vault;',
        'StartupNotify=false',
        ''
    ].join('\n');

    const windowsCmd: GeneratedArtifact = { filename: `${commandName}.cmd`, content: cmdContent };
    const posixSh: GeneratedArtifact = { filename: `${commandName}.sh`, content: shContent };
    const linuxDesktop: GeneratedArtifact = {
        filename: `${commandName}.desktop`,
        content: desktopContent
    };

    return {
        platform,
        windowsCmd,
        posixSh,
        linuxDesktop,
        primary: platform === 'win32' ? windowsCmd : posixSh
    };
}

export function generateFileAssociationManifest(
    options: FileAssociationOptions
): FileAssociationManifest {
    const appName = options.appName ?? 'AURELIAN OS';
    const rawExt = options.extension ?? '.aurelian';
    const extension = rawExt.startsWith('.') ? rawExt : `.${rawExt}`;
    const mimeType = options.mimeType ?? 'application/x-aurelian-vault';
    const progId = options.progId ?? 'AurelianOS.Vault.1';
    const launcherPath = resolve(options.launcherPath);
    const regCommand = escapeRegString(`"${launcherPath}" "%1"`);

    const regContent = [
        'Windows Registry Editor Version 5.00',
        '',
        `[HKEY_CURRENT_USER\\Software\\Classes\\${extension}]`,
        `@="${escapeRegString(progId)}"`,
        `"Content Type"="${escapeRegString(mimeType)}"`,
        '',
        `[HKEY_CURRENT_USER\\Software\\Classes\\${progId}]`,
        `@="${escapeRegString(appName)} Vault"`,
        '',
        `[HKEY_CURRENT_USER\\Software\\Classes\\${progId}\\shell\\open\\command]`,
        `@="${regCommand}"`,
        ''
    ].join('\r\n');

    const xmlContent = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">',
        `  <mime-type type="${escapeXmlText(mimeType)}">`,
        `    <comment>${escapeXmlText(appName)} Vault Snapshot</comment>`,
        `    <glob pattern="*${escapeXmlText(extension)}"/>`,
        '  </mime-type>',
        '</mime-info>',
        ''
    ].join('\n');

    return {
        extension,
        mimeType,
        progId,
        windowsReg: {
            filename: 'aurelian-file-associations.reg',
            content: regContent
        },
        xdgMimeXml: {
            filename: 'aurelian-vault-mime.xml',
            content: xmlContent
        }
    };
}

export function createSignedReleaseManifest(
    files: readonly ReleaseArtifactInput[],
    signingSecretOrHmac: string | Uint8Array,
    options: ReleaseManifestOptions = {}
): SignedReleaseManifest {
    const secretKey = assertNonEmptySecret(signingSecretOrHmac);
    const baseDir = resolve(options.baseDir ?? process.cwd());
    const byPath = new Map<string, ReleaseArtifactEntry>();

    for (const item of files) {
        const { path, bytes } = readArtifactBytes(item, baseDir);
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        byPath.set(path, { path, sha256, bytes: bytes.length });
    }

    const entries = [...byPath.values()].sort((a, b) =>
        a.path < b.path ? -1 : a.path > b.path ? 1 : 0
    );

    const unsigned: Omit<SignedReleaseManifest, 'signature'> = {
        format: 'aurelian-release-manifest-v1',
        version: options.version ?? '0.0.2',
        channel: options.channel ?? 'local',
        createdAt: options.createdAt ?? Date.now(),
        algorithm: 'hmac-sha256',
        files: entries
    };

    const signature = createHmac('sha256', secretKey)
        .update(canonicalManifestPayload(unsigned))
        .digest('hex');

    return { ...unsigned, signature };
}

export function verifySignedReleaseManifest(
    manifest: SignedReleaseManifest,
    files: readonly ReleaseArtifactInput[],
    secret: string | Uint8Array,
    options: { baseDir?: string; allowExtraFiles?: boolean } = {}
): ReleaseVerificationResult {
    const emptyResult = (reason: string): ReleaseVerificationResult => ({
        valid: false,
        reason,
        mismatchedFiles: [],
        missingFiles: [],
        extraFiles: []
    });

    if (
        !manifest ||
        manifest.format !== 'aurelian-release-manifest-v1' ||
        manifest.algorithm !== 'hmac-sha256' ||
        !Array.isArray(manifest.files) ||
        typeof manifest.signature !== 'string'
    ) {
        return emptyResult('Unsupported or malformed release manifest.');
    }

    const secretKey = assertNonEmptySecret(secret);
    const expectedHex = createHmac('sha256', secretKey)
        .update(canonicalManifestPayload(manifest))
        .digest('hex');

    const actualBuf = Buffer.from(manifest.signature, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (
        actualBuf.length !== expectedBuf.length ||
        actualBuf.length === 0 ||
        !timingSafeEqual(actualBuf, expectedBuf)
    ) {
        return emptyResult('Invalid release manifest HMAC signature.');
    }

    const baseDir = resolve(options.baseDir ?? process.cwd());
    const actualFiles = new Map<string, { sha256: string; bytes: number }>();
    for (const item of files) {
        const { path, bytes } = readArtifactBytes(item, baseDir);
        actualFiles.set(path, {
            sha256: createHash('sha256').update(bytes).digest('hex'),
            bytes: bytes.length
        });
    }

    const expectedPaths = new Set<string>();
    const missingFiles: string[] = [];
    const mismatchedFiles: string[] = [];

    for (const entry of manifest.files) {
        const clean = normalizeManifestPath(entry.path);
        expectedPaths.add(clean);
        const actual = actualFiles.get(clean);
        if (!actual) {
            missingFiles.push(clean);
        } else if (actual.sha256 !== entry.sha256 || actual.bytes !== entry.bytes) {
            mismatchedFiles.push(clean);
        }
    }

    const extraFiles: string[] = [];
    if (!options.allowExtraFiles) {
        for (const path of actualFiles.keys()) {
            if (!expectedPaths.has(path)) {
                extraFiles.push(path);
            }
        }
    }

    if (missingFiles.length > 0 || mismatchedFiles.length > 0 || extraFiles.length > 0) {
        return {
            valid: false,
            reason: 'Release artifact checksum mismatch.',
            mismatchedFiles,
            missingFiles,
            extraFiles
        };
    }

    return {
        valid: true,
        mismatchedFiles: [],
        missingFiles: [],
        extraFiles: []
    };
}
