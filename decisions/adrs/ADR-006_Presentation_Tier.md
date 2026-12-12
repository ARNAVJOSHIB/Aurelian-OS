# ADR-006: Zero-Dependency Presentation Tier and Interaction Bridge

**Status:** Approved
**Date:** 2026-11-25
**Decision ID:** ADR-006

---

## 1. Context

`DS-001` establishes AURELIAN OS's token-driven monochrome and red instrument interface. Meanwhile, `ADR-002` mandates Local First operation (no runtime dependency on external origins) and `ADR-004` mandates zero runtime npm dependencies across the platform.

A presentation layer that pulls CSS frameworks, JavaScript bundlers, or remote font CDNs violates `ADR-002` and `ADR-004`. Conversely, a static HTML page with hardcoded numbers violates `ARCH-000` §6.1–§6.2 and `DS-001` §6 ("The Interface Is an Instrument").

---

## 2. Problem Statement

The platform needs a browser-rendered dashboard and interactive Intent → Recommendation surface for Alpha 0.1 that:
1. Requires zero external runtime or build-time frontend frameworks.
2. Works completely offline with self-hosted typography and tokens.
3. Preserves the strict boundary `UI → Interaction → Kernel → Engines → Storage` (`ARCH-000` §8) without placing business logic in the browser or bypassing the Kernel.

---

## 3. Decision

AURELIAN OS implements a **Zero-Dependency Presentation Tier** served by a Node-native **Interaction Layer**:

1. **Presentation (`src/web/`).** Vanilla semantic HTML, CSS custom-property tokens (`tokens.css`, `typography.css`, `layout.css`, `components.css`), and browser-native ES modules (`app.js`) without bundlers or client frameworks.
2. **Interaction Host (`src/interaction/`).** A `node:http` server translates user gestures and form intents into validated Kernel `Command` and `Query` envelopes, dispatches them through `AurelianKernel`, and streams Kernel and Engine `Event` notifications via Server-Sent Events (`GET /api/events`).
3. **Strict Thin-Client Rule.** The browser UI computes no Agency State, Agency Score, constraints, or interventions locally; it renders authoritative query results and events emitted through the Kernel.

---

## 4. Rationale

Explicitly linking to MSS Constitutional Principles:

* **Principle 1, Truth over comfort.** Direct streaming from `kernel.queryBus`, `kernel.getHealth()`, `kernel.getMetrics()`, and `kernel.eventBus` guarantees the dashboard reflects actual system state rather than illustrative placeholders.
* **Principle 3, Agency over automation.** Interventions are surfaced as advisory recommendations requiring explicit human action (`Accept` or `Reject`) before outcome state advances.
* **Principle 6, Local First.** `node:http` plus bundled local assets deliver full offline functionality on `localhost`.

---

## 5. Alternatives Considered

* **Alternative A: React/Vite/Tailwind SPA.** Rejected. Introduces hundreds of build/runtime dependencies, conflicting with `ADR-004`.
* **Alternative B: CDN-hosted fonts and icon libraries.** Rejected. Fails offline and leaks telemetry to third-party origins, violating `ADR-002` and `MSS` Principle 8 (Privacy by design).
* **Alternative C: Desktop Electron/Tauri shell in Alpha 0.1.** Deferred to Phase 13 (`Desktop`); the web surface proves the Interaction → Kernel boundary first.

---

## 6. Self-Hosted Assets and Offline Guarantee

The presentation tier ships all visual assets locally within `src/web/`:

* Open-licence variable fonts (`Space Grotesk` and `JetBrains Mono`) are stored locally as `.woff2` files in `src/web/fonts/` with their `SIL Open Font License 1.1` provenance (`LICENSE-FONTS.txt`) and `tools/fetch-fonts.mjs` for reproducible offline updates.
* Zero `<link>` tags, `<script>` tags, or `@import` rules may point to third-party origins at runtime.
* Static asset serving restricts paths strictly inside `src/web/` to prevent path traversal.

---

## 7. Tradeoffs

**Advantages:** zero frontend build step; zero runtime npm dependencies; instant startup within the MSS §16 `< 2s` budget; exact adherence to `DS-001` tokens; testable via Node's native `fetch` against ephemeral localhost ports.

**Costs:** manual DOM rendering helpers in `src/web/app.js`; disciplined state synchronization via `/api/snapshot` and SSE `/api/events`.

---

## 8. Risks

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Business logic leaks into `src/web/app.js` | High | `app.js` only formats displays and dispatches Kernel Commands/Queries; all reasoning stays in `AgencyEngine`. |
| XSS via user-submitted observation text | High | Render all dynamic strings using `textContent` or DOM element construction, never unescaped `innerHTML`. |
| Directory traversal in static HTTP handler | Medium | Resolve and verify canonical paths start with the configured `src/web/` root before reading. |

---

## 9. Affected Documents

* `specifications/design/DS-001_Design_System.md` — governed by this ADR (`DS-001` §0).
* `tools/fetch-fonts.mjs` — implements §6 asset bundling.
* `PROGRESS.md` — tracks Alpha 0.1 dashboard and Phase 8 UI/UX progress.

---

## 10. Data Honesty and Prototype Labelling

Per `MSS` Principle 1 (*Truth over comfort*) and `DS-001` §72–§73, §96–§97, the presentation tier shall never imply data or capabilities the underlying runtime does not possess:

* Every Agency, Focus, Commitment, Constraint, Intervention, and Kernel telemetry figure shown on the primary dashboard must originate from a live `AurelianKernel` query, metric, health check, or event stream.
* Before observations exist, the UI must honestly report baseline/empty evidence and low assessment confidence rather than fabricating historical trends.
* Future subsystems not yet implemented (e.g., Knowledge Graph, Chronicle Finance, Reflection Engine) must be clearly labelled as unattached or awaiting Phase 3+/4+ rather than populated with synthetic numbers.

---

## 11. Compliance

* `src/web/` shall contain zero external network URLs in HTML, CSS, or JS.
* `src/interaction/` communicates with engines exclusively through `AurelianKernel` (`commandBus`, `queryBus`, `eventBus`, `getMetrics()`, `getHealth()`).
* Integration tests verify the full HTTP Intent → Kernel → AgencyEngine → Event → Snapshot loop.

---

## 12. Future Revisions

Re-evaluate in Phase 8/13 when adding multi-view routing, authenticated local sessions (Phase 11), or desktop packaging.
