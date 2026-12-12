// src/tests/unit/platform-ops.test.ts
//
// Unit tests for Phase 13/14/16 platform adapters, crash telemetry, PWA assets, and ops tooling.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

import { FailureLog } from '../../kernel/diagnostics/FailureLog.ts';
import { CrashReporter, redactSensitiveText } from '../../platform/CrashReporter.ts';
import {
    createSignedReleaseManifest,
    detectHostCapabilities,
    generateFileAssociationManifest,
    generateLauncherScript,
    verifySignedReleaseManifest
} from '../../platform/desktop.ts';

test('CrashReporter attaches to FailureLog, redacts secrets/paths, and rotates JSONL', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aurelian-crash-'));
    try {
        const reporter = new CrashReporter({
            crashDir: dir,
            maxFileBytes: 420,
            maxFiles: 3,
            extraSensitiveValues: ['top-secret-value-99']
        });

        const log = new FailureLog(16);
        const detach = reporter.attachTo(log);

        const home = homedir();
        log.record(
            'ai:http',
            new Error(
                `Failed at ${home}/vault with Bearer abcdef123456 apiKey="sk-test_1234567890" and top-secret-value-99`
            )
        );
        log.record('security:key', 'C:\\Users\\alice\\secrets.pem token=mysecrettoken123');
        reporter.captureError('sync:delta', new Error('-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----'), {
            passphrase: 'correct-horse-battery',
            nested: { path: '/home/bob/.aurelian/db' }
        });

        const initialReports = reporter.listCrashReports();
        assert.equal(initialReports.length, 3);

        const first = initialReports[0]!;
        assert.ok(!first.message.includes(home));
        assert.ok(!first.message.includes('abcdef123456'));
        assert.ok(!first.message.includes('sk-test_1234567890'));
        assert.ok(!first.message.includes('top-secret-value-99'));
        assert.ok(first.message.includes('<HOME>'));
        assert.ok(first.message.includes('[REDACTED]'));

        const second = initialReports[1]!;
        assert.ok(!second.message.includes('alice'));
        assert.ok(!second.message.includes('mysecrettoken123'));

        const third = initialReports[2]!;
        assert.ok(!third.message.includes('SECRET'));
        assert.equal(third.metadata?.['passphrase'], '[REDACTED]');
        assert.equal((third.metadata?.['nested'] as { path: string })?.path, '<HOME>/.aurelian/db');

        // Write more entries to trigger rotation across maxFiles=3 and evict oldest files
        for (let i = 0; i < 6; i += 1) {
            log.record(`engine:test-${i}`, `Rotating dump payload sequence number ${i} padding text`);
        }

        const files = readdirSync(dir).filter(f => f.startsWith('crash-log.jsonl'));
        assert.equal(files.length, 3, `expected 3 rotated files, got ${files.join(', ')}`);

        const reports = reporter.listCrashReports();
        assert.ok(reports.length >= 3 && reports.length < 9);

        const limited = reporter.listCrashReports({ limit: 2 });
        assert.equal(limited.length, 2);
        assert.equal(limited[1]?.id, reports[reports.length - 1]?.id);

        detach();
        const beforeDetachCount = reporter.listCrashReports().length;
        log.record('after:detach', new Error('should not persist'));
        assert.equal(reporter.listCrashReports().length, beforeDetachCount);

        reporter.clearCrashReports();
        assert.deepEqual(reporter.listCrashReports(), []);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('redactSensitiveText scrubs PEM keys, bearer tokens, and home paths', () => {
    const out = redactSensitiveText(
        'Authorization: Bearer xyz987654 /Users/jane/aurelian password="hunter2"'
    );
    assert.ok(!out.includes('xyz987654'));
    assert.ok(!out.includes('/Users/jane'));
    assert.ok(!out.includes('hunter2'));
});

test('desktop adapters generate launchers, file associations, and signed manifests', () => {
    const caps = detectHostCapabilities();
    assert.equal(caps.supportsNodeNativeRuntime, true);
    assert.equal(caps.pwaCapable, true);
    assert.ok(caps.launcherTargets.includes('win32-cmd'));
    assert.ok(caps.fileAssociationTargets.includes('win32-reg-hkcu'));

    const launchers = generateLauncherScript({
        projectRoot: '/tmp/aurelian test',
        port: 4210,
        platform: 'win32'
    });
    assert.equal(launchers.primary.filename, 'aurelian-os.cmd');
    assert.ok(launchers.windowsCmd.content.includes('PORT=4210'));
    assert.ok(launchers.windowsCmd.content.includes('--disable-warning=ExperimentalWarning'));
    assert.ok(launchers.posixSh.content.includes("AURELIAN_ROOT='"));
    assert.ok(launchers.linuxDesktop.content.includes('MimeType=application/x-aurelian-vault;'));

    const assoc = generateFileAssociationManifest({
        launcherPath: 'C:\\Aurelian OS\\.aurelian\\desktop\\aurelian-os.cmd'
    });
    assert.ok(assoc.windowsReg.content.includes('HKEY_CURRENT_USER\\Software\\Classes\\.aurelian'));
    assert.ok(!assoc.windowsReg.content.includes('\\\\\\\\'));
    assert.ok(assoc.windowsReg.content.includes('\\" %1\\"') || assoc.windowsReg.content.includes('\\"%1\\"'));
    assert.ok(assoc.xdgMimeXml.content.includes('<glob pattern="*.aurelian"/>'));

    const secret = 'signing-secret-key';
    const artifacts = [
        { path: 'dist/app/main.js', content: 'console.log("aurelian");' },
        { path: 'src/web/manifest.webmanifest', content: '{"name":"AURELIAN OS"}' }
    ];
    const manifest = createSignedReleaseManifest(artifacts, secret, {
        version: '0.0.2',
        channel: 'test',
        createdAt: 1700000000000
    });

    assert.equal(verifySignedReleaseManifest(manifest, artifacts, secret).valid, true);
    assert.equal(verifySignedReleaseManifest(manifest, artifacts, 'wrong-secret').valid, false);

    const tampered = [
        { path: 'dist/app/main.js', content: 'console.log("tampered");' },
        { path: 'src/web/manifest.webmanifest', content: '{"name":"AURELIAN OS"}' }
    ];
    const mismatchRes = verifySignedReleaseManifest(manifest, tampered, secret);
    assert.equal(mismatchRes.valid, false);
    assert.deepEqual(mismatchRes.mismatchedFiles, ['dist/app/main.js']);

    const missingRes = verifySignedReleaseManifest(manifest, [artifacts[0]!], secret);
    assert.equal(missingRes.valid, false);
    assert.deepEqual(missingRes.missingFiles, ['src/web/manifest.webmanifest']);

    const extraRes = verifySignedReleaseManifest(
        manifest,
        [...artifacts, { path: 'dist/extra.js', content: 'x' }],
        secret
    );
    assert.equal(extraRes.valid, false);
    assert.deepEqual(extraRes.extraFiles, ['dist/extra.js']);

    assert.throws(() => createSignedReleaseManifest(artifacts, ''), TypeError);
});

test('PWA manifest and Service Worker have Steampunk tokens and zero https:// links', () => {
    const manifestRaw = readFileSync(resolve('src/web/manifest.webmanifest'), 'utf8');
    const swRaw = readFileSync(resolve('src/web/sw.js'), 'utf8');

    assert.equal(manifestRaw.includes('https://'), false, 'manifest must contain zero https:// URLs');
    assert.equal(swRaw.includes('https://'), false, 'sw.js must contain zero https:// URLs');

    const manifest = JSON.parse(manifestRaw) as {
        background_color: string;
        theme_color: string;
        display: string;
        icons: Array<{ src: string; type: string }>;
    };
    assert.equal(manifest.background_color, '#F5DEB3');
    assert.equal(manifest.theme_color, '#5C0000');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons[0]?.src.startsWith('data:image/svg+xml,'));

    assert.ok(swRaw.includes("'/app.js'"));
    assert.ok(swRaw.includes("'/manifest.webmanifest'"));
    assert.ok(swRaw.includes('/api/'));
});

test('operations tools install-desktop.mjs and release.mjs execute cleanly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aurelian-ops-'));
    try {
        mkdirSync(join(dir, 'dist', 'app'), { recursive: true });
        mkdirSync(join(dir, 'src', 'web'), { recursive: true });
        writeFileSync(join(dir, 'dist', 'app', 'main.js'), 'export const ok = true;\n', 'utf8');
        writeFileSync(join(dir, 'src', 'web', 'index.html'), '<html></html>\n', 'utf8');
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'aurelian-os', version: '0.0.2' }), 'utf8');

        const installScript = resolve('tools/install-desktop.mjs');
        const releaseScript = resolve('tools/release.mjs');

        const dryDesktopOut = execFileSync(
            process.execPath,
            [installScript, '--root', dir, '--dry-run'],
            { encoding: 'utf8' }
        );
        assert.ok(dryDesktopOut.includes('[dry-run]'));
        assert.equal(existsSync(join(dir, '.aurelian', 'desktop')), false);

        execFileSync(process.execPath, [installScript, '--root', dir], { encoding: 'utf8' });
        assert.ok(existsSync(join(dir, '.aurelian', 'desktop', 'aurelian-os.cmd')));
        assert.ok(existsSync(join(dir, '.aurelian', 'desktop', 'aurelian-os.sh')));
        assert.ok(existsSync(join(dir, '.aurelian', 'desktop', 'aurelian-os.desktop')));
        assert.ok(existsSync(join(dir, '.aurelian', 'desktop', 'aurelian-file-associations.reg')));
        assert.ok(existsSync(join(dir, '.aurelian', 'desktop', 'aurelian-vault-mime.xml')));

        const dryReleaseOut = execFileSync(
            process.execPath,
            [releaseScript, '--root', dir, '--dry-run', '--secret', 'ci-secret'],
            { encoding: 'utf8' }
        );
        assert.ok(dryReleaseOut.includes('verified=true'));
        assert.ok(dryReleaseOut.includes('3 files'));
        assert.equal(existsSync(join(dir, '.aurelian', 'releases')), false);

        execFileSync(
            process.execPath,
            [releaseScript, '--root', dir, '--secret', 'ci-secret'],
            { encoding: 'utf8' }
        );
        const manifestPath = join(dir, '.aurelian', 'releases', 'release-manifest-0.0.2.json');
        assert.ok(existsSync(manifestPath));
        const parsedManifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
            format: string;
            files: Array<{ path: string }>;
        };
        assert.equal(parsedManifest.format, 'aurelian-release-manifest-v1');
        assert.equal(parsedManifest.files.length, 3);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
