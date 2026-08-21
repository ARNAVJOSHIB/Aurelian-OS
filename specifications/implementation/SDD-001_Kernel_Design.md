# SDD-001: Kernel Implementation Design

**Status:** Approved
**Version:** 1.1 (Alpha 0.1 Constraint)
**SDD ID:** SDD-001
**Governed by:** RFC-001 (Cognitive Kernel), RM-001 (Kernel Runtime Model), ADR-004 (Zero-Dependency Node-Native Runtime)

---

## 1. Purpose
Defines the software design for the AURELIAN Cognitive Kernel. The Kernel's singular responsibility is orchestration. It does not calculate agency, store domain data, or process AI logic.

### 1.1 Revision note (v1.0 → v1.1)
Version 1.0 §4 described a directory layout (`contracts/`, `bus/`) that the implementation never adopted. Rather than restructure working, tested code to match a document, §4 is corrected to describe the actual layout, which is the better design: separating the command, query, and event buses into distinct modules keeps each transport's single responsibility explicit, whereas a combined `bus/` directory invites them to share state.

Version 1.1 also records the technology constraints established by ADR-004, which v1.0 predates.

---

## 2. Orchestration Flow

```text
Boot
  ↓
Configuration
  ↓
Runtime
  ↓
Command
  ↓
Engine
  ↓
Event
  ↓
Context
  ↓
Response
```

---

## 3. Core Interfaces (Contracts)
The implementation begins with pure TypeScript interfaces defining the orchestration boundaries. Business logic is strictly deferred.

* **`Kernel`:** The orchestrator owning lifecycle and exposing the three primitives.
* **`Command`:** A standardized intent envelope (`id`, `type`, `payload`, `metadata`).
* **`Query`:** A standardized read-only request envelope.
* **`Event`:** A standardized historical outcome envelope.
* **`Engine`:** The contract every cognitive engine must implement to register with the Kernel.
* **`CommandBus` / `QueryBus` / `EventBus`:** The three transports of RFC-001 §7.
* **`EngineRegistry`:** Engine identity and lookup.
* **`KernelMetrics`:** The observability surface of RFC-001 §12.

All contracts live in a single module (`kernel/interfaces/`) so that the full orchestration boundary can be read in one file. Implementations import contracts; contracts import nothing.

---

## 4. Subsystem Isolation
The codebase isolates contracts from implementations. One directory per transport, so no two transports can quietly share state.

```text
src/
└── kernel/
    ├── interfaces/     (Contracts and types — imports nothing)
    │   └── index.ts
    ├── core/           (Kernel implementation, lifecycle, metrics)
    │   └── AurelianKernel.ts
    ├── registry/       (Engine and service registries)
    │   └── LocalEngineRegistry.ts
    ├── command-bus/    (State-changing dispatch, single handler)
    │   └── LocalCommandBus.ts
    ├── query-bus/      (Read-only dispatch, single handler)
    │   └── LocalQueryBus.ts
    └── event-bus/      (Broadcast publication, many subscribers)
        └── LocalEventBus.ts
```

The `Local` prefix denotes an in-process implementation. It marks the seam at which a future
out-of-process or persistent transport would substitute without changing the contracts.

**Dependency rule.** `interfaces/` has no imports. `core/` imports `interfaces/` and the three
transports plus the registry. Transports import `interfaces/` only. No transport imports another
transport. No transport imports `core/`.

---

## 5. Alpha 0.1 Constraints
For the Alpha 0.1 vertical slice, the Kernel relies on in-memory collections for the Registry and Event Bus. Persistent queues, cross-process IPC, and complex scheduling are deferred to prove the architecture first.

---

## 6. Technology Constraints (ADR-004)

These are permanent, not provisional:

* **Zero runtime dependencies.** The Kernel imports only `node:` builtins.
* **Erasable syntax only.** No `enum`, no `namespace`, no constructor parameter properties. Enforced by `erasableSyntaxOnly` in `tsconfig.json`, so violations fail the typecheck gate.
* **ESM with explicit `.ts` import specifiers.** Sources execute directly under Node's native type-stripping; `tsc` rewrites specifiers to `.js` for distribution builds.
* **Private state uses `#` fields**, not the TypeScript `private` modifier, wherever the field must be genuinely inaccessible at runtime rather than merely compile-time-checked.
* **Verification gate.** `npm run verify` (typecheck, then tests) must pass before any commit.

---

## 7. Metrics Design

`KernelMetrics` is assembled on demand rather than maintained as a live object, so that reading
metrics cannot perturb the values being read (RFC-001 §12: *observability shall not modify platform
behavior*).

Counters are incremented in the public bus wrappers, not inside the transport implementations. This
keeps the transports free of observability concerns and means a substituted transport inherits
measurement for free.

Latency is measured with `performance.now()` around the full dispatch, including engine execution.

> **Known gap.** Query latency is not currently measured; `averageDispatchTime` and
> `peakDispatchTime` describe commands only. Tracked in `PROGRESS.md` under Phase 2.
