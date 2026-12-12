# ADR-007: Steampunk Vitoriano Interface Identity (Superseding DS-001 Aesthetics)

**Status:** Approved
**Date:** 2026-11-25
**Decision ID:** ADR-007
**Supersedes:** Visual language, color tokens, and typography aesthetics in `DS-001` (`specifications/design/DS-001_Design_System.md`)

---

## 1. Context

`DS-001` established a Nothing-inspired monochrome and red aesthetic for AURELIAN OS. Following product-owner direction (`2026-11-25`), the platform adopts **Steampunk Vitoriano** as the visual identity for both its public landing page (`site/index.html`) and the live Cognitive OS console (`src/web/`), translating Victorian mechanical instrumentation—exposed clockwork, riveted brass plates, letterpress typography, mahogany leather surfaces, and gas-lamp glows—into software UI.

---

## 2. Problem Statement

Adopting an ornate 19th-century aesthetic while maintaining AURELIAN OS's architectural guarantees requires resolving two tensions:
1. **External CDN dependency vs. Local First (`ADR-002`, `ADR-004`, `ADR-006 §6`).** The Steampunk Vitoriano landing template specifies Tailwind CDN and Google Fonts CDN, whereas the OS runtime (`src/web/`) must execute completely offline with zero external network origins.
2. **Ornamentation vs. Instrumentation (`MSS` Principle 1 & 4).** Mechanical motion and textures must communicate live system state (`Kernel`, `AgencyEngine`, `AttentionEngine`) rather than fabricating decorative metrics.

---

## 3. Decision

1. **Supersede Visual Tokens (`src/web/`):** Replace `DS-001`'s monochrome palette with Steampunk Vitoriano tokens:
   * Primary: Brass (`#B5A642`), Rich Mahogany (`#5C0000`), Sepia (`#704214`), Parchment (`#F5DEB3`).
   * Secondary: Copper (`#B87333`), Deep Teal (`#008080`), Clockwork Orange (`#D46A00`), Ivory (`#FFFFF0`), Charcoal Ink (`#1C1410` — no pure `#000000`).
   * Typography: `'IM Fell English', serif` (letterpress display & body) paired with `'JetBrains Mono', monospace` (technical telemetry & numerical gauges).
   * Mode: Full Parchment Light presentation (`Light: Full / Dark: No`), preserving high legibility without inverted dark-mode compromises.
2. **Isolate Marketing Landing Page (`site/index.html`):** Place the public landing page using Tailwind CDN + Google Fonts CDN inside `site/index.html` outside `src/web/`, adapting all hero copy, asymmetric features, guild testimonials, and 3 charter tiers (`Sovereign Local`, `Artificer Edition`, `Guild Self-Hosted`) authentically to AURELIAN OS.
3. **Preserve Offline Purity Inside `src/web/`:** The OS console (`src/web/`) remains 100% self-contained with zero `https://` runtime links, using pure CSS custom-property styles, inline SVG mechanical illustrations/icons, and self-hosted fonts.

---

## 4. Rationale

* **Principle 1, Truth over comfort.** Every chronometer, pressure readout, gear speed, and ledger row in `src/web/` remains driven exclusively by live Kernel queries and SSE events.
* **Principle 2, Architecture before implementation.** Documenting the aesthetic shift via `ADR-007` preserves traceability (`MSS §25`) rather than silently breaking `DS-001` or `ADR-006`.
* **Principle 6, Local First.** Isolating external CDN assets to `site/index.html` keeps the core Cognitive OS runtime 100% functional offline.

---

## 5. Alternatives Considered

* **Alternative A: Keep `DS-001` monochrome and add Steampunk only on `/landing`.** Rejected by product-owner choice (`A1`) requesting unified Steampunk Vitoriano identity across `src/web/` as well.
* **Alternative B: Import Tailwind CDN directly into `src/web/index.html`.** Rejected (`A2`) to keep the OS runtime offline-pure and zero-dependency.

---

## 6. Affected Documents & Artifacts

* `specifications/design/DS-001_Design_System.md` — visual tokens and aesthetic language superseded by `ADR-007` (functional instrument contracts §6, §24–§28, and data-honesty rules retained).
* `src/web/css/tokens.css`, `typography.css`, `components.css`, `src/web/index.html`, `src/web/app.js` — updated to Steampunk Vitoriano without external URLs.
* `site/index.html` — standalone Tailwind-based AURELIAN OS Steampunk Vitoriano landing page.
* `PROGRESS.md` — records `ADR-007` and Phase 8 update.

---

## 7. Compliance

* `src/web/**` must contain zero external `https://` links (verified continuously by `agency-runtime.test.ts`).
* `npm run verify` (`tsc --noEmit` + all unit/integration/stress tests) must pass after all changes.
