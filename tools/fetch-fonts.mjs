// tools/fetch-fonts.mjs
//
// Fetches the self-hosted open-licence web fonts AURELIAN's presentation tier uses,
// and generates `src/web/fonts/fonts.css` from what it actually downloaded.
//
// Why this script exists rather than a `<link>` to a font CDN:
//   * ADR-002 (Local First) — the interface must render with no third-party origin reachable.
//   * ADR-006 §6 — the presentation tier ships its own assets; no runtime CDN dependency.
//   * DS-001 §10.2 — NType82 is proprietary. The spec requires "an available equivalent
//     rather than attempting to imitate proprietary typography through image assets."
//
// The downloaded .woff2 files are committed, so the build never needs network access.
// This script is only re-run to update or add a face, and is deliberately plain .mjs so
// neither tsconfig compiles it.
//
// Run: node tools/fetch-fonts.mjs

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = 'src/web/fonts';

// A modern browser UA is required: the Google Fonts CSS API serves .ttf to unrecognised
// clients and .woff2 (roughly 60% smaller) to browsers that advertise support.
const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * Both faces are variable fonts, so one file serves the whole weight range and we
 * emit a single @font-face per subset with a `font-weight` range rather than one
 * @font-face per weight pointing at the same bytes.
 */
const FAMILIES = [
    {
        // DS-001 §10.1 asks for "technical character" with "high legibility". Space Grotesk
        // is a geometric grotesque with the squared terminals and single-storey shapes the
        // Nothing-inspired direction depends on, under the OFL.
        query: 'Space+Grotesk:wght@300..700',
        family: 'Space Grotesk',
        slug: 'space-grotesk',
        weightRange: '300 700',
        license: 'SIL Open Font License 1.1',
        designer: 'Florian Karsten'
    },
    {
        // DS-001 §10.2 names JetBrains Mono directly for metrics, clocks, numerals and
        // system identifiers.
        query: 'JetBrains+Mono:wght@400..800',
        family: 'JetBrains Mono',
        slug: 'jetbrains-mono',
        weightRange: '400 800',
        license: 'SIL Open Font License 1.1',
        designer: 'JetBrains'
    },
    {
        // ADR-007 Steampunk Vitoriano display & letterpress body serif.
        query: 'IM+Fell+English',
        family: 'IM Fell English',
        slug: 'im-fell-english',
        weightRange: '400',
        license: 'SIL Open Font License 1.1',
        designer: 'Igino Marini'
    }
];

// Only Latin is shipped. The other subsets Google serves (Cyrillic, Greek, Vietnamese)
// would roughly quadruple the payload for glyphs the interface does not currently render.
// Adding a locale is a deliberate act: extend this list and re-run.
const WANTED_SUBSETS = new Set(['latin', 'latin-ext']);

/** Splits the Google Fonts stylesheet into `{ subset, src, unicodeRange }` records. */
function parseFaces(css) {
    const faces = [];
    // Each block is preceded by a `/* subset */` comment naming the subset it covers.
    const blocks = css.split('/*').slice(1);
    for (const block of blocks) {
        const subset = block.slice(0, block.indexOf('*/')).trim();
        const src = /url\((https:\/\/[^)]+\.woff2)\)/.exec(block)?.[1];
        const unicodeRange = /unicode-range:\s*([^;]+);/.exec(block)?.[1]?.trim();
        if (subset && src && unicodeRange) faces.push({ subset, src, unicodeRange });
    }
    return faces;
}

async function get(url, as) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    return as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : await res.text();
}

async function main() {
    await mkdir(OUT_DIR, { recursive: true });

    const rules = [];
    const provenance = [];

    for (const f of FAMILIES) {
        const css = await get(
            `https://fonts.googleapis.com/css2?family=${f.query}&display=swap`,
            'text'
        );

        const faces = parseFaces(css).filter(x => WANTED_SUBSETS.has(x.subset));
        if (faces.length === 0) throw new Error(`no wanted subset found for ${f.family}`);

        // A variable font serves every subset from a distinct file, but the same file can
        // repeat across the per-weight blocks Google emits. Deduplicate by subset.
        const bySubset = new Map();
        for (const face of faces) if (!bySubset.has(face.subset)) bySubset.set(face.subset, face);

        for (const [subset, face] of bySubset) {
            const filename = `${f.slug}-${subset}.woff2`;
            const bytes = await get(face.src, 'buffer');
            await writeFile(join(OUT_DIR, filename), bytes);

            rules.push(
                `@font-face {\n` +
                `    font-family: '${f.family}';\n` +
                `    font-style: normal;\n` +
                `    font-weight: ${f.weightRange};\n` +
                // `swap` over `block`: DS-001 §45 forbids layout shift during loading, and a
                // blocked first paint is a worse failure than one reflow of already-legible text.
                `    font-display: swap;\n` +
                `    src: url('./${filename}') format('woff2');\n` +
                `    unicode-range: ${face.unicodeRange};\n` +
                `}`
            );

            provenance.push(
                `${filename.padEnd(34)} ${f.family} (${subset}) — ${(bytes.length / 1024).toFixed(1)} KB`
            );
            console.log(`  ${filename}  ${(bytes.length / 1024).toFixed(1)} KB`);
        }
    }

    const header =
        `/* src/web/fonts/fonts.css\n` +
        ` *\n` +
        ` * GENERATED by tools/fetch-fonts.mjs — do not edit by hand.\n` +
        ` *\n` +
        ` * Self-hosted per ADR-002 (Local First) and ADR-006 §6: the interface must render\n` +
        ` * with no third-party origin reachable. DS-001 §10.2 requires an available equivalent\n` +
        ` * to the proprietary NType82 face rather than an imitation of it.\n` +
        ` *\n` +
        FAMILIES.map(f => ` * ${f.family} — ${f.license}, ${f.designer}\n`).join('') +
        ` */\n`;

    await writeFile(join(OUT_DIR, 'fonts.css'), `${header}\n${rules.join('\n\n')}\n`, 'utf8');

    const notice =
        `AURELIAN OS — bundled font assets\n` +
        `=================================\n\n` +
        `The .woff2 files in this directory are redistributed under the SIL Open Font\n` +
        `License, Version 1.1, which permits bundling and redistribution provided this\n` +
        `notice is retained. They are not modified.\n\n` +
        FAMILIES.map(f =>
            `${f.family}\n` +
            `  Designer: ${f.designer}\n` +
            `  Licence:  ${f.license}\n` +
            `  Source:   Google Fonts (fonts.gstatic.com), via tools/fetch-fonts.mjs\n`
        ).join('\n') +
        `\nFull licence text: https://openfontlicense.org/open-font-license-official-text/\n\n` +
        `Files\n-----\n${provenance.join('\n')}\n\n` +
        `Regenerate with:  node tools/fetch-fonts.mjs\n`;

    await writeFile(join(OUT_DIR, 'LICENSE-FONTS.txt'), notice, 'utf8');

    console.log(`\nWrote ${rules.length} @font-face rules to ${OUT_DIR}/fonts.css`);
}

await main();
