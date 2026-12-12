# AURELIAN OS — Platform Bible

**Status:** Approved  
**Format:** Canonical Markdown Handbook (per `STD-002` & `.architecture/notebook.md`)  
**Governed by:** `MSS_v1.0.md`, `AGENTS.md`, `ADR-001` through `ADR-008`

---

## 1. Product Philosophy

AURELIAN OS is a **Cognitive Operating System**, not a task manager, note app, habit tracker, or conversational chatbot (`MSS §7`, `ADR-001`). Its sole objective is to compound long-term **human agency**—the user's capacity to think, learn, decide, create, and execute.

### Core Constitutional Commitments (`MSS §12`, `§14`)

1. **Agency Over Automation (`ADR-003`):** AI serves as cognitive infrastructure—expanding analysis, surfacing alternatives, and exposing evidence (`[Observed]`, `[Inferred]`, `[Hypothesis]`, `[Recommendation]`). It never replaces human judgment or silently commits meaningful decisions.
2. **State Over Score (`RFC-002 §17`, `RFC-007`, `INV-008`):** The platform optimizes a five-dimension **Agency State** (`clarity`, `execution`, `attention`, `learning`, `autonomy`). **Agency Score** (`0–100`) is a purely observational projection with an imbalance penalty (`τ = 0.45`), never a target to game.
3. **Local First (`ADR-002`, `INV-001`):** The user's device is the primary execution environment and source of truth (`node:sqlite` + WAL). Cloud sync and remote AI inference are optional augmentations; losing network connectivity never disables core cognition.
4. **Attention as Highest Resource (`MSS §12.4`):** Every UI instrument and Kernel scheduler policy (`AttentionCommandQueue`) protects sustained focus instead of manufacturing addictive engagement (`INV-009`).
5. **Truth Over Comfort (`MSS §12.1`):** Missing evidence lowers confidence (`0.15–0.98`) rather than fabricating certainty, and swallowed runtime faults are recorded transparently in `FailureLog`.

---

## 2. Engineering Philosophy

Architectural integrity takes precedence over implementation speed (`AGENTS.md`).

| Principle | Enforcement Mechanism |
| :--- | :--- |
| **Zero Runtime Dependencies (`ADR-004`)** | `package.json` `dependencies` stays permanently empty; runtime relies exclusively on Node `>=24` built-ins (`node:sqlite`, `node:crypto`, `node:http`, `node:test`). |
| **Native TypeScript Execution (`ADR-004`)** | `erasableSyntaxOnly: true` and `verbatimModuleSyntax: true` guarantee `.ts` files run directly under Node type-stripping with explicit `.ts` relative specifiers. |
| **Ponytail Discipline (`ADR-008`)** | Ship the smallest complete change that solves the requirement. Delete dead abstractions, keep modules single-purpose, and never invent speculative layers. |
| **Composition Over Inheritance (`ADR-005`)** | `BaseEngine` is a thin, optional declarative adapter outside `src/kernel/`; domain reasoning composes pure models and injected `IRepository<T>` ports. |
| **Executable Validation (`AGENTS.md`)** | No milestone is complete on paper; every change must pass `npm run verify` (`typecheck` + `node:test` unit/integration/stress suites) and `npm run build`. |

---

## 3. Steampunk Vitoriano Design Language

Visual identity follows `ADR-007` (superseding `DS-001` monochrome tokens while retaining `DS-001 §6, §24–§28` functional instrument contracts).

### Visual & Instrumental Rules

* **The Interface Is an Instrument (`DS-001 §6`):** Every card answers a concrete state question (*What changed? What requires attention? What can I decide?*). Decorative metrics and synthetic placeholders are forbidden (`ADR-006 §10`).
* **Palette (`src/web/css/tokens.css`):** Full Parchment Light presentation—Parchment (`#F5DEB3`), Ivory (`#FFFFF0`), Brass (`#B5A642`), Rich Mahogany (`#5C0000`), Sepia (`#704214`), Copper (`#B87333`), Deep Teal (`#008080`), Clockwork Orange (`#D46A00`), and Charcoal Ink (`#1C1410`, never pure `#000000`).
* **Typography (`src/web/fonts/fonts.css`):** Self-hosted `'IM Fell English'` (letterpress serif) paired with `'JetBrains Mono'` (telemetry gauges and timestamps).
* **Offline Purity (`ADR-006 §6`, `ADR-007 §3`):** Zero `https://` runtime links inside `src/web/` (including `manifest.webmanifest` and `sw.js`). Marketing/charter content using external CDNs lives isolated in `site/index.html`.
* **Mechanical State Feedback:** Rotating gear rings (`--gear-animation-duration`), dot matrices, and circular chronometers reflect live Kernel mode (`Deep Work` slows cadence; interventions trigger Clockwork Orange emphasis) and respect `prefers-reduced-motion`.

---

## 4. Three-Primitive Architecture

```text
User Interfaces (src/web/, CLI, Desktop Host, PWA)
       │
Interaction Layer (src/interaction/AurelianRuntime, HttpServer)
       │
──────────────────────────────────────────────────────────
Cognitive Kernel (src/kernel/ — domain-agnostic runtime)
  ├── CommandBus   (state-changing, single handler)
  ├── QueryBus     (read-only, deterministic, single handler)
  ├── EventBus     (immutable historical facts, multi-subscriber)
  ├── AttentionCommandQueue (critical | focused | normal | background)
  ├── FailureLog   (bounded ring buffer + FailureReporter sink)
  └── Lifecycle    (Shutdown -> Booting -> Configuring -> Registering -> Validating -> Ready/Running/Paused/SafeMode)
──────────────────────────────────────────────────────────
       │                    │                    │
Platform Services     Cognitive Engines     Chronicles
(Storage, AI, Memory) (15 domain engines)   (cross-engine workflows)
       │
Local Knowledge Store (src/storage/ — node:sqlite + WAL + FTS5 + domain_records)
       │
Sync & Security (src/sync/ HLC deltas, src/security/ Auth, Vault, AuditLog)
```

### Non-Negotiable Boundaries (`ARCH-000 §8`)

* **Kernel Purity:** `src/kernel/**` never imports `src/engines/`, `src/storage/`, `src/interaction/`, or `src/app/`, and contains zero domain nouns (`Agency`, `Finance`, `Knowledge`, `Health`, `Research`, `Memory`).
* **Engine Isolation:** Sibling engines never import each other directly; cross-domain reactions live in `src/chronicles/` communicating solely via `kernel.eventBus`, `kernel.commandBus`, and `kernel.queryBus`.
* **Storage Containment (`ADR-004 §10`):** Only `src/storage/**` imports `node:sqlite`.
* **Fail-Safe Observability (`ARCH-002`):** The Kernel never logs to `console`; host crash telemetry attaches `CrashReporter` (`src/platform/CrashReporter.ts`) to `kernel.failures.setReporter(...)` with automatic secret/path redaction.

---

## 5. Writing Standards & ARB Review Process

* **Authority Order (`AGENTS.md`):** `AGENTS.md` → `ADR` → `ARCH` / `RFC` / `RM` → `SDD` → `Code`.
* **Artifact Singularity (`STD-002`):** Every specification has one job (`MSS` constitution, `ADR` why, `ARCH` topology, `RFC` behavior, `RM` lifecycle, `SDD` implementation). Never duplicate normative contracts across docs.
* **Traceability (`MSS §25`):** Every ADR cites affected MSS sections; every RFC cites governing ADRs and declares an **Excluded Scope** (`ARB Note`); every code change cites its RFC and passes `npm run verify`.
* **Architecture Review Board (`templates/Review.template.md`):** Every significant change undergoes structured review (`Executive Summary`, `Strengths`, `Weaknesses`, `Architectural Debt`, `Risks`, `Testing Status`, `Recommended Improvements`, `Approval Status`). **Veto Rule:** Any proposal violating constitutional principles, creating hidden coupling, duplicating existing primitives, or adding speculative dependencies is rejected with a simpler alternative.
