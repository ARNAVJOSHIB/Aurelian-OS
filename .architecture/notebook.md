# The Architect's Notebook

This is the internal architectural scratchpad (`STD-002` governance log). It is never shipped as user documentation.

## Active Thoughts
- [x] Initialize ADR-001 (Why Human Operating System?) — Approved in `decisions/adrs/ADR-001_Why_Human_Operating_System.md`.
- [x] Determine format for Platform Bible — **Resolved:** Single canonical plain-Markdown handbook at `docs/PLATFORM_BIBLE.md` (`STD-002` Artifact Singularity, `ADR-004` zero-dependency tooling), linking authoritatively to `specifications/`, `decisions/adrs/`, `standards/`, and `templates/` without duplicating normative spec prose.

## Review Notes
- **ADR-004 (Node-Native Runtime):** Eliminated `ts-node` and external test/DB runtime dependencies; Node 24 native type-stripping (`erasableSyntaxOnly: true`), `node:test`, and `node:sqlite` keep the supply chain at 0 runtime dependencies.
- **ADR-007 (Steampunk Vitoriano Identity):** Offline console (`src/web/`) uses self-hosted fonts and SVG instruments with zero `https://` runtime URLs; Tailwind CDN marketing surface remains isolated in `site/index.html`.
- **ADR-008 & RFC-010 (Phases 2–20 Completion):** Declarative `BaseEngine` dispatch, shared SQLite `domain_records` table (Migration v2), Chronicles separated out of `AurelianRuntime` into `src/chronicles/`, `SafeMode` diagnostic subset, dynamic `RegisterEngine`/`UnregisterEngine`, zero-dep desktop host adapters, and offline PWA shell.
- **Platform Bible Decision:** No static-site doc generator (Docusaurus/MkDocs/VitePress) will be added, preserving `ADR-004` zero-dependency discipline; `docs/PLATFORM_BIBLE.md` serves as the unified architectural, philosophical, and editorial entry point.

## Future Ideas
- Evaluate signed multi-device relay transport options (post-1.0) under a dedicated ADR while keeping local SQLite as primary source of truth (`ADR-002`).
- Consider deterministic WASM/worker sandbox isolation if untrusted third-party community plugins exceed `PluginManager` capability wrapper scope (`ADR-008`).

## Design Experiments
- Offline PWA `/api/widget` compact telemetry card validated alongside `sw.js` cache-first static shell + network-first API fallback (`ADR-008 §4`).
