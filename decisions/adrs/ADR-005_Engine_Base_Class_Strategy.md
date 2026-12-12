# ADR-005: Engine Base-Class Strategy and Domain Isolation

**Status:** Approved
**Date:** 2026-11-25
**Decision ID:** ADR-005

---

## 1. Context

Phase 3 introduces cognitive engines beginning with the Agency Engine (`RFC-002`), backed by an in-memory repository (`AGENTS.md`, `PROGRESS.md`). During early prototyping, `BaseEngine` and `AgencyEngine` were placed inside `src/kernel/engines/` and `IRepository`/`InMemoryRepository` were placed inside `src/kernel/storage/`.

This creates two architectural hazards:

1. **Boundary contamination.** `AGENTS.md` and `RFC-001` §4 forbid domain concepts (`Agency`, `Finance`, `Knowledge`, `Memory`, `Health`, `Research`) and persistence implementations from residing inside the Cognitive Kernel. `ARCH-000` §8 defines explicit unidirectional boundaries: `Kernel -> Engines -> Services -> Storage`.
2. **Inheritance lock-in.** `AGENTS.md` prefers composition over inheritance. A heavy base class inside the Kernel would couple every engine—including test doubles (`MockEngine`) and playground demonstrators (`EchoEngine`)—to shared base behavior and invite domain logic into the runtime center.

---

## 2. Problem Statement

Cognitive engines share mechanical boilerplate (identity fields, default no-op lifecycle hooks, safe fallback results for unclaimed commands and queries), yet must remain decoupled from the Kernel and free to compose domain models and repositories independently.

---

## 3. Decision

AURELIAN OS separates the **Kernel contract** from **optional engine composition helpers** and **storage boundaries**:

1. **Pure Kernel Contract (`src/kernel/interfaces/index.ts`).** The Kernel defines only the structural `Engine` interface. Any object satisfying `Engine` (including `MockEngine` and `playground/engines/*`) may register without inheriting from any base class.
2. **Domain & Storage Isolation.** Cognitive engines reside outside `src/kernel/` under `src/engines/<domain>/` (e.g., `src/engines/agency/`). Storage contracts and repository implementations reside under `src/storage/` (and later `src/services/`), never inside `src/kernel/`.
3. **Thin Optional `BaseEngine` (`src/engines/BaseEngine.ts`).** An abstract adapter `BaseEngine` implements only mechanical `Engine` defaults (`id`, `name`, `version`, default async lifecycle methods, and safe rejection of unclaimed commands/queries). It contains zero domain state, zero persistence logic, and zero scheduling logic.
4. **Composition for Domain Behavior.** Concrete engines compose pure domain models (e.g., `AgencyModel`) and injected repository abstractions (`IRepository<T>`), keeping reasoning deterministic, testable in isolation, and storage-agnostic.

---

## 4. Rationale

Explicitly linking to MSS Constitutional Principles:

* **Principle 2, Architecture before implementation.** Keeping `src/kernel/` strictly domain-agnostic prevents monolithic drift as 15 cognitive engines are introduced across Phase 3.
* **Principle 9, Evolution without instability.** Making `BaseEngine` optional and thin means engines can evolve independently or replace inheritance with pure composition without breaking `EngineRegistry` or existing tests.
* **Engineering Charter ("Prefer composition over inheritance", "Keep modules small", "Keep dependencies explicit").** Injected `IRepository<T>` dependencies allow the Alpha 0.1 in-memory store to be swapped for `node:sqlite` in Phase 5 without altering `AgencyEngine` cognition.

---

## 5. Alternatives Considered

* **Alternative A: Keep `BaseEngine` and domain engines inside `src/kernel/`.** Rejected. Directly violates `AGENTS.md` ("Nothing inside the Kernel should reference: ... Agency") and `ARCH-000` §8.
* **Alternative B: Mandate `BaseEngine` inheritance for all engines.** Rejected. Forces `MockEngine` and lightweight adapters into unnecessary inheritance and creates a fragile base-class surface.
* **Alternative C: Pure functions only, no `BaseEngine`.** Partially adopted via domain models (`AgencyModel`), while retaining a minimal optional `BaseEngine` adapter outside the Kernel for shared `Engine` lifecycle defaults and type-safe dispatch wrapping.

---

## 6. Tradeoffs

**Advantages:** clean architectural boundaries; `src/kernel/` remains 100% domain-agnostic; repositories are explicitly injected; domain reasoning can be unit-tested without booting the Kernel; `MockEngine` and `EchoEngine` require no changes.

**Costs:** one additional top-level source hierarchy (`src/engines/`, `src/storage/`) and explicit dependency wiring at startup (`src/interaction/`).

---

## 7. Risks

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Domain logic creeps into `BaseEngine` | Medium | `BaseEngine` must remain stateless with zero imports beyond `src/kernel/interfaces/index.ts`. |
| Engines reach across `src/engines/<other>` directly | High | Enforce `ARCH-000` §8: engines communicate only through Kernel primitives (`Command`, `Query`, `Event`). |
| Non-erasable syntax or broken `.js` import specifiers | Low | Mechanically enforced by `npm run verify` (`tsc --noEmit` + `node --test`). |

---

## 8. Consequences

**Easier:** auditing Kernel purity; testing cognitive models as pure functions; swapping `InMemoryRepository` for `SqliteRepository` in Phase 5; onboarding subsequent Phase 3 engines (`Decision`, `Attention`, `Context`).

**More difficult:** placing quick stubs inside `src/kernel/`; bypassing repository injection with module-level globals.

---

## 9. Affected Documents

* `PROGRESS.md` — unblocks Phase 3 (`ADR-005` gate satisfied) and records relocated module boundaries.
* `specifications/implementation/SDD-001_Kernel_Design.md` — Kernel layout remains free of `engines/` and `storage/`.
* `specifications/implementation/SDD-002_Agency_Engine.md` — implements this strategy for `AgencyEngine` and `IRepository`.

---

## 10. Compliance

* `src/kernel/**` shall contain zero imports from `src/engines/**`, `src/storage/**`, or `src/interaction/**`, and zero references to domain nouns (`Agency`, `Finance`, `Health`, `Knowledge`, `Memory`, `Research`).
* All relative imports in `src/**/*.ts` shall use explicit `.ts` extensions per `ADR-004`.
* `npm run verify` must pass after every structural change.

---

## 11. Future Revisions

Re-evaluate when `RFC-003` (Service Registry) introduces formal platform services (`KnowledgeService`, `MemoryService`, `StorageService`) and shared engine capability descriptors.
