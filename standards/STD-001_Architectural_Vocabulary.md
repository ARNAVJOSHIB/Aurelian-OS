# STD-001: Architectural Vocabulary

**Status:** Approved
**Version:** 1.0
**Standard ID:** STD-001
**Governed by:** MSS v1.0 (§9, §10), ARCH-000, ADR-001

---

## 1. Scope

Defines the canonical architectural vocabulary of the AURELIAN Platform so specifications, code, tests, and reviews remain unambiguous across subsystems (`ADR-001 §8`).

---

## 2. Core Platform Terminology

| Term | Canonical Definition | Never Means |
| :--- | :--- | :--- |
| **Cognitive Kernel** | Domain-agnostic orchestration runtime managing lifecycle, command/query/event routing, scheduling, context propagation, and health monitoring (`src/kernel/`). | Business logic, persistence, AI reasoning, or UI |
| **Engine** | Autonomous cognitive reasoning unit implementing one domain capability via Kernel primitives and injected ports (`src/engines/*`). | UI component, direct database driver, or sibling engine caller |
| **Platform Service** | Reusable domain-independent infrastructure registered before engines (`StorageService`, `AiService`, `MemoryService`). | Cognitive reasoning engine or domain workflow |
| **Chronicle** | Domain workflow coordinator subscribing to Kernel events and dispatching Kernel commands/queries across capabilities (`src/chronicles/*`). | Direct engine-to-engine import or infrastructure store |
| **Module** | Cohesive replaceable code unit inside a layer with explicit dependencies. | Independent runtime engine |
| **Layer** | Horizontal architectural boundary (`UI`, `Interaction`, `Kernel`, `Services`, `Engines`, `Chronicles`, `Storage`, `Sync`). | Arbitrary directory grouping |
| **Component** | Deployable software unit or monitored runtime participant (`Engine`, `PlatformService`). | Domain entity |
| **Entity** | Versioned domain object defined in `ONT-001` with unique `id` (`INV-004`) and `version` (`INV-005`). | Raw SQLite table |
| **Client** | End-user interface surface (local Steampunk Vitoriano console, PWA, CLI) containing zero domain logic. | Backend server or Kernel |
| **Command** | Synchronous, single-destination, state-changing intent envelope (`Command<T>`). | Read-only query or broadcast notification |
| **Query** | Read-only, side-effect-free, deterministic information request envelope (`Query<T>`). | State mutation |
| **Event** | Immutable historical fact describing a completed outcome (`Event<T>`). | Request for future work |
| **Agency State** | Multidimensional capacity vector (`clarity`, `execution`, `attention`, `learning`, `autonomy`) optimized by the platform (`RFC-007`). | Scalar KPI target |
| **Agency Score** | Derived, purely observational `[0, 100]` projection computed from Agency State (`INV-008`). | Direct optimization target or human worth |
| **Constraint** | Evidence-backed cognitive bottleneck detected during Agency assessment. | Unexplained alert |
| **Intervention** | Advisory action proposal with rationale and alternatives requiring explicit human decision (`ADR-003`). | Autonomous automated action |
| **Safe Mode** | Degraded Kernel state entered on boot/validation failure allowing only diagnostic and recovery commands (`RM-001`, `RFC-010`). | Normal execution mode |
| **Plugin** | SHA-256 verified, capability-scoped external engine extension registered through `PluginManager` (`RFC-010`). | Unbounded arbitrary code injection |
| **HLC** | Hybrid Logical Clock timestamp ordering local-first sync deltas across devices (`RFC-010 §7`). | Wall-clock override |

---

## 3. Glossary Identifier & Runtime ID Standard (`MSS §9`)

| Prefix | Artifact / Identifier Scope | Example |
| :--- | :--- | :--- |
| `MSS` | Master System Specification (frozen constitutional baseline) | `MSS_v1.0` |
| `ADR` | Architectural Decision Record (Why) | `ADR-008` |
| `ARCH` | Architecture Specification (Structural boundaries & topology) | `ARCH-002` |
| `RFC` | Request for Comments (Subsystem behavior & contracts) | `RFC-010` |
| `RM` | Runtime Model (States, transitions, execution semantics) | `RM-001` |
| `SDD` | System Design Document (Implementation design & schemas) | `SDD-005` |
| `PRD` | Product Requirements Document (User outcomes & UX) | `PRD-001` |
| `STD` / `ONT` | Platform standards and canonical domain ontology | `STD-001`, `ONT-001` |
| `DS` | Interface Design System | `DS-001` |
| `REV` | Architecture Review Board evaluation (`templates/Review.template.md`) | `REV-001` |
| `engine:` | Runtime `EngineId` namespace | `engine:agency` |
| `service:` | Runtime `ServiceId` namespace | `service:storage` |
| `cmd-` / `qry-` / `corr-` | Runtime envelope and traceability identifiers | `corr-uuid` |

---

## 4. Boundary Vocabulary Rules

1. Never refer to a `PlatformService` as an `Engine`, or an `Engine` as a `Chronicle`.
2. Never use "Kernel" to describe anything inside `src/engines/`, `src/storage/`, `src/interaction/`, or `src/web/`.
3. Never describe `AgencyScore` as a target or reward metric; always preserve the `AgencyState` vs `AgencyScore` distinction (`RFC-002 §17`).
