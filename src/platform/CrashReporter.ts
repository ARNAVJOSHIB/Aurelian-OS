// src/platform/CrashReporter.ts
//
// Zero-dependency host crash and isolated-failure JSONL reporter (Phase 13/16, ARCH-002).
// Structurally compatible with Kernel FailureLog.setReporter(...) without importing src/kernel/.

import {
    appendFileSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmSync,
    statSync
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

export interface CrashFailureRecord {
    readonly source: string;
    readonly message: string;
    readonly at: number;
    readonly stack?: string;
    readonly metadata?: Record<string, unknown>;
}

export interface StoredCrashReport {
    readonly id: string;
    readonly source: string;
    readonly message: string;
    readonly at: number;
    readonly isoTime: string;
    readonly pid: number;
    readonly platform: string;
    readonly nodeVersion: string;
    readonly stack?: string;
    readonly metadata?: Record<string, unknown>;
}

export interface CrashReporterOptions {
    /** Directory where rotating JSONL crash logs are stored. Defaults to `.aurelian/crashes`. */
    crashDir?: string;
    /** Active log file name inside `crashDir`. Defaults to `crash-log.jsonl`. */
    fileName?: string;
    /** Rotate active log once appending would exceed this byte limit. Defaults to 65536 (64 KiB). */
    maxFileBytes?: number;
    /** Total files retained including active file (`1` = truncate on overflow). Defaults to 5. */
    maxFiles?: number;
    /** Whether OS user-home path segments are replaced with `<HOME>`. Defaults to `true`. */
    redactHomeDir?: boolean;
    /** Additional literal secrets to scrub from recorded messages, stacks, and metadata. */
    extraSensitiveValues?: readonly string[];
}

export interface ReporterTarget {
    setReporter(reporter: ((record: CrashFailureRecord) => void) | null): void;
}

const DEFAULT_MAX_FILE_BYTES = 64 * 1024;
const DEFAULT_MAX_FILES = 5;
const SENSITIVE_KEY_RE =
    /^(?:api[_-]?key|secret|passphrase|password|token|authorization|private[_-]?key|hmac(?:_?secret)?)$/i;
const INLINE_SECRET_RE =
    /(["']?(?:api[_-]?key|secret|passphrase|password|token|authorization|private[_-]?key|hmac(?:_?secret)?)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;}\]]+)/gi;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const PEM_RE = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const PREFIX_TOKEN_RE = /\b(?:sk|ghp|gho|ghu|ghs|xoxb|xoxp|aurelian)[_-][A-Za-z0-9._-]{8,}\b/g;
const WIN_HOME_RE = /[A-Za-z]:(?:\\|\/)Users(?:\\|\/)[^\\/\s"'`]+/g;
const POSIX_HOME_RE = /\/(?:home|Users)\/[^/\s"'`]+/g;

function escapeRegex(literal: string): string {
    return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactSensitiveText(
    input: string,
    options: { redactHomeDir?: boolean; extraSensitiveValues?: readonly string[] } = {}
): string {
    let out = input
        .replace(PEM_RE, '[REDACTED_PEM]')
        .replace(BEARER_RE, 'Bearer [REDACTED]')
        .replace(INLINE_SECRET_RE, (_match, prefix: string) => `${prefix}[REDACTED]`)
        .replace(PREFIX_TOKEN_RE, '[REDACTED_TOKEN]');

    if (options.redactHomeDir !== false) {
        const home = homedir();
        if (home.length > 0) {
            const normalized = home.replace(/\\/g, '/');
            out = out.split(home).join('<HOME>').split(normalized).join('<HOME>');
        }
        out = out.replace(WIN_HOME_RE, '<HOME>').replace(POSIX_HOME_RE, '<HOME>');
    }

    if (options.extraSensitiveValues) {
        for (const secret of options.extraSensitiveValues) {
            if (secret.length >= 4) {
                out = out.replace(new RegExp(escapeRegex(secret), 'g'), '[REDACTED]');
            }
        }
    }

    return out;
}

function sanitizeValue(
    value: unknown,
    redactOpts: { redactHomeDir?: boolean; extraSensitiveValues?: readonly string[] },
    seen: WeakSet<object>,
    depth: number
): unknown {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') return redactSensitiveText(value, redactOpts);
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (value instanceof Error) {
        return {
            name: value.name,
            message: redactSensitiveText(value.message, redactOpts),
            ...(value.stack ? { stack: redactSensitiveText(value.stack, redactOpts) } : {})
        };
    }
    if (typeof value !== 'object') return String(value);
    if (depth >= 5) return '[MAX_DEPTH]';
    if (seen.has(value)) return '[CIRCULAR]';
    seen.add(value);

    if (Array.isArray(value)) {
        return value.map(item => sanitizeValue(item, redactOpts, seen, depth + 1));
    }

    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
        clean[key] = SENSITIVE_KEY_RE.test(key)
            ? '[REDACTED]'
            : sanitizeValue(val, redactOpts, seen, depth + 1);
    }
    return clean;
}

export class CrashReporter {
    readonly #crashDir: string;
    readonly #fileName: string;
    readonly #maxFileBytes: number;
    readonly #maxFiles: number;
    readonly #redactHomeDir: boolean;
    readonly #extraSensitiveValues: readonly string[];
    #sequence = 0;

    constructor(options: CrashReporterOptions = {}) {
        this.#crashDir = resolve(options.crashDir ?? join('.aurelian', 'crashes'));
        this.#fileName = options.fileName ?? 'crash-log.jsonl';
        if (this.#fileName.trim().length === 0 || /[\\/]/.test(this.#fileName)) {
            throw new TypeError('CrashReporter fileName must be a single non-empty filename.');
        }

        const maxBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
        if (!Number.isInteger(maxBytes) || maxBytes < 128) {
            throw new TypeError('CrashReporter maxFileBytes must be an integer >= 128.');
        }
        this.#maxFileBytes = maxBytes;

        const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
        if (!Number.isInteger(maxFiles) || maxFiles < 1) {
            throw new TypeError('CrashReporter maxFiles must be a positive integer.');
        }
        this.#maxFiles = maxFiles;

        this.#redactHomeDir = options.redactHomeDir ?? true;
        this.#extraSensitiveValues = [...(options.extraSensitiveValues ?? [])];
    }

    get crashDir(): string {
        return this.#crashDir;
    }

    get activeLogPath(): string {
        return join(this.#crashDir, this.#fileName);
    }

    /** Returns a synchronous `(record) => void` sink assignable to `FailureLog.setReporter(...)`. */
    asReporter(): (record: CrashFailureRecord) => void {
        return record => {
            this.report(record);
        };
    }

    /** Attaches this reporter to a `FailureLog`-shaped target and returns a detach callback. */
    attachTo(target: ReporterTarget): () => void {
        const sink = this.asReporter();
        target.setReporter(sink);
        return () => {
            target.setReporter(null);
        };
    }

    /** Attaches Node uncaughtException & unhandledRejection listeners and returns an uninstaller. */
    installProcessHandlers(): () => void {
        const onUncaught = (err: unknown): void => {
            this.captureError('process:uncaughtException', err);
        };
        const onRejection = (reason: unknown): void => {
            this.captureError('process:unhandledRejection', reason);
        };
        process.on('uncaughtException', onUncaught);
        process.on('unhandledRejection', onRejection);
        return () => {
            process.off('uncaughtException', onUncaught);
            process.off('unhandledRejection', onRejection);
        };
    }

    captureError(
        source: string,
        error: unknown,
        metadata?: Record<string, unknown>
    ): StoredCrashReport {
        const message = error instanceof Error ? error.message : String(error);
        const stack = error instanceof Error ? error.stack : undefined;
        return this.report({
            source,
            message,
            at: Date.now(),
            ...(stack !== undefined ? { stack } : {}),
            ...(metadata !== undefined ? { metadata } : {})
        });
    }

    report(record: CrashFailureRecord): StoredCrashReport {
        const redactOpts = {
            redactHomeDir: this.#redactHomeDir,
            extraSensitiveValues: this.#extraSensitiveValues
        };

        this.#sequence += 1;
        const at = Number.isFinite(record.at) ? record.at : Date.now();
        const sanitizedMeta =
            record.metadata !== undefined
                ? (sanitizeValue(record.metadata, redactOpts, new WeakSet(), 0) as Record<string, unknown>)
                : undefined;

        const entry: StoredCrashReport = {
            id: `crash-${at}-${this.#sequence}`,
            source: redactSensitiveText(record.source, redactOpts),
            message: redactSensitiveText(record.message, redactOpts),
            at,
            isoTime: new Date(at).toISOString(),
            pid: process.pid,
            platform: process.platform,
            nodeVersion: process.version,
            ...(record.stack !== undefined
                ? { stack: redactSensitiveText(record.stack, redactOpts) }
                : {}),
            ...(sanitizedMeta !== undefined ? { metadata: sanitizedMeta } : {})
        };

        this.#writeLine(JSON.stringify(entry) + '\n');
        return entry;
    }

    /** Deterministic readback ordered oldest-first across rotated and active JSONL files. */
    listCrashReports(options: { limit?: number } = {}): StoredCrashReport[] {
        if (!existsSync(this.#crashDir)) return [];

        const rotatedPrefix = `${this.#fileName}.`;
        const rotatedFiles = readdirSync(this.#crashDir)
            .filter(name => name.startsWith(rotatedPrefix))
            .map(name => ({
                name,
                index: Number(name.slice(rotatedPrefix.length))
            }))
            .filter(item => Number.isInteger(item.index) && item.index >= 1)
            .sort((a, b) => b.index - a.index)
            .map(item => join(this.#crashDir, item.name));

        const files = [...rotatedFiles];
        if (existsSync(this.activeLogPath)) {
            files.push(this.activeLogPath);
        }

        const reports: StoredCrashReport[] = [];
        for (const filePath of files) {
            const raw = readFileSync(filePath, 'utf8');
            for (const line of raw.split(/\r?\n/)) {
                const trimmed = line.trim();
                if (trimmed.length === 0) continue;
                try {
                    const parsed = JSON.parse(trimmed) as StoredCrashReport;
                    if (
                        typeof parsed.source === 'string' &&
                        typeof parsed.message === 'string' &&
                        typeof parsed.at === 'number'
                    ) {
                        reports.push(parsed);
                    }
                } catch {
                    // Ignore incomplete/corrupted trailing JSONL lines.
                }
            }
        }

        if (options.limit !== undefined) {
            if (options.limit <= 0) return [];
            return reports.slice(-options.limit);
        }
        return reports;
    }

    clearCrashReports(): void {
        if (!existsSync(this.#crashDir)) return;
        const rotatedPrefix = `${this.#fileName}.`;
        for (const entry of readdirSync(this.#crashDir)) {
            if (entry === this.#fileName || entry.startsWith(rotatedPrefix)) {
                rmSync(join(this.#crashDir, entry), { force: true });
            }
        }
    }

    #writeLine(line: string): void {
        mkdirSync(this.#crashDir, { recursive: true });
        const target = this.activeLogPath;
        const lineBytes = Buffer.byteLength(line, 'utf8');

        if (existsSync(target)) {
            const size = statSync(target).size;
            if (size > 0 && size + lineBytes > this.#maxFileBytes) {
                this.#rotate();
            }
        }

        appendFileSync(target, line, 'utf8');
    }

    #rotate(): void {
        const target = this.activeLogPath;
        if (this.#maxFiles <= 1) {
            rmSync(target, { force: true });
            return;
        }

        const oldest = `${target}.${this.#maxFiles - 1}`;
        rmSync(oldest, { force: true });

        for (let idx = this.#maxFiles - 2; idx >= 1; idx -= 1) {
            const src = `${target}.${idx}`;
            const dst = `${target}.${idx + 1}`;
            if (existsSync(src)) {
                renameSync(src, dst);
            }
        }

        if (existsSync(target)) {
            renameSync(target, `${target}.1`);
        }
    }
}
