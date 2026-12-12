# SDD-001: Kernel Implementation Design

**Status:** Approved
**Version:** 1.2 (Alpha 0.1 Constraint)
**SDD ID:** SDD-001
**Governed by:** RFC-001 (Cognitive Kernel), RM-001 (Kernel Runtime Model), ADR-004 (Zero-Dependency Node-Native Runtime)

---

## 1. Purpose
Defines the software design for the AURELIAN Cognitive Kernel. The Kernel's singular responsibility is orchestration. It does not calculate agency, store domain data, or process AI logic.

### 1.1 Revision note (v1.0 → v1.1)
Version 1.0 §4 described a directory layout (`contracts/`, `bus/`) that the implementation never adopted. Rather than restructure working, tested code to match a document, §4 is corrected to describe the actual layout, which is the better design: separating the command, query, and event buses into distinct modules keeps each transport's single responsibility explicit, whereas a combined `bus/` directory invites them to share state.

Version 1.1 also records the technology constraints established by ADR-004, which v1.0 predates.

### 1.2 Revision note (v1.1 → v1.2)
Records the Phase 2 build: two new subsystems (`validation/`, `diagnostics/`), the routing-result
types the transports return to the kernel, and the closure of the query-latency gap.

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
* **`KernelHealth` / `ComponentHealth`:** Per-component and aggregate health.
* **`LEGAL_TRANSITIONS`:** The RM-001 §3.1 transition graph, expressed as data.

All contracts live in a single module (`kernel/interfaces/`) so that the full orchestration boundary can be read in one file. Implementations import contracts; contracts import nothing.

### 3.1 The transition graph is data, not control flow
`LEGAL_TRANSITIONS` lives in `interfaces/` as a `Readonly<Record<KernelState, readonly KernelState[]>>`
and `LifecycleStateMachine` reads it. It is deliberately not a `switch`.

A switch would put the specification (RM-001 §3.1) and its enforcement in two places that can drift
apart silently. As data there is exactly one edit site, and the test suite can walk the whole
state × state matrix to prove every unlisted transition is refused — which a switch cannot be
asked to enumerate about itself.

### 3.2 Routing results
`LocalCommandBus.dispatch` returns `RoutedCommandResult`, which extends `CommandResult` with
`engineId` and `crashed`. `LocalQueryBus` does the same via `RoutedQueryResult`.

They are structural extensions, so the public `CommandBus` / `QueryBus` contracts are unchanged and
callers see exactly what RFC-001 §7 promises. The kernel reads the extra fields to attribute health
and emit `IntentDispatched` without duplicating the routing decision the bus already made.

`crashed` exists because "the engine returned a failure" and "the engine threw" are different facts.
The first is an engine working correctly on an input it rejects; the second is an engine that is
broken. Collapsing them would make health monitoring meaningless.

---

## 4. Subsystem Isolation
The codebase isolates contracts from implementations. One directory per transport, so no two transports can quietly share state.

```text
src/
├── kernel/
│   ├── interfaces/     (Contracts, types, and the transition graph — imports nothing)
│   │   └── index.ts
│   ├── core/           (Kernel implementation, lifecycle, health)
│   │   ├── AurelianKernel.ts
│   │   ├── LifecycleStateMachine.ts
│   │   └── HealthMonitor.ts
│   ├── validation/     (Envelope validation at the boundary)
│   │   └── envelope.ts
│   ├── diagnostics/    (Bounded record of isolated failures)
│   │   └── FailureLog.ts
│   ├── registry/       (Engine and service registries)
│   │   └── LocalEngineRegistry.ts
│   ├── command-bus/    (State-changing dispatch, single handler)
│   │   └── LocalCommandBus.ts
│   ├── query-bus/      (Read-only dispatch, single handler)
│   │   └── LocalQueryBus.ts
│   └── event-bus/      (Broadcast publication, many subscribers)
│       └── LocalEventBus.ts
├── testing/            (MockEngine — a controllable Engine test double)
├── playground/         (Demonstration engines and the stress scenario)
└── tests/
    ├── unit/           (One file per kernel subsystem)
    ├── integration/    (Whole-kernel behaviour, and the playground engines)
    └── stress/         (Load and performance budgets)
```

The `Local` prefix denotes an in-process implementation. It marks the seam at which a future
out-of-process or persistent transport would substitute without changing the contracts.

**Dependency rule.** `interfaces/` has no imports. `core/` imports `interfaces/`, the three
transports, the registry, `validation/` and `diagnostics/`. Transports import `interfaces/`,
`validation/` and `diagnostics/` only. No transport imports another transport. No transport
imports `core/`.

### 4.1 Why validation is its own subsystem
Envelope validation is a boundary concern shared by all three transports, so it belongs to none of
them. Putting it in `validation/` keeps it single-sourced, and keeps the rule visible: **an invalid
envelope never reaches an engine.**

Validation returns *all* problems rather than the first, because a caller fixing one field at a time
across successive failures is a worse experience than being told everything at once.

It deliberately does not inspect `payload`. The kernel is domain agnostic — it has no basis on
which to judge a payload, and `undefined` is a legitimate payload for a command that carries no
arguments. Payload validation belongs to the engine that owns the domain.

### 4.2 Why testing/ is separate from playground/
`playground/engines/*` are fixed-behaviour demonstration artifacts: they show what an Engine looks
like. `testing/MockEngine.ts` is a controllable instrument: every lifecycle call is counted and
every failure mode is injectable. Conflating them would mean either polluting the demonstrations
with test hooks or writing tests against behaviour that cannot be varied.

---

## 5. Alpha 0.1 Constraints
For the Alpha 0.1 vertical slice, the Kernel relies on in-memory collections for the Registry and Event Bus. Persistent queues, cross-process IPC, and complex scheduling are deferred to prove the architecture first.

---

## 5A. Test Strategy

The Kernel is the component every other component depends on, so its tests assert *guarantees*,
not merely that the happy path runs.

| Layer | Location | What it establishes |
| :--- | :--- | :--- |
| Unit | `src/tests/unit/` | Each subsystem in isolation, including the failure modes callers rely on |
| Integration | `src/tests/integration/` | Whole-kernel lifecycle, event vocabulary, failure containment, observability |
| Stress | `src/tests/stress/` | Accounting exactness and state-machine integrity under load; MSS §16-derived budgets |

Three techniques the suite depends on:

* **Exhaustive matrices over the specification.** The lifecycle test walks every
  `state × state` pair and asserts each one absent from `LEGAL_TRANSITIONS` is refused *and* leaves
  the state unchanged. It also proves by reachability that no specified state is unreachable — a
  guard that refuses everything would otherwise pass a hand-written list of illegal transitions.
* **Regression tests for the specific bug, not the general area.** The event bus tests name their
  targets: mid-delivery subscribe must not affect the in-flight event; mid-delivery unsubscribe must
  not skip a subscriber via index shifting; a repeated unsubscribe must not evict whoever now
  occupies that index.
* **Asserting the counters, not just the behaviour.** Under load the interesting failures are drift
  in accounting and a state machine stuck in `Running`, neither of which any functional assertion
  would catch.

Performance budgets are stated with their derivation (see `src/tests/stress/performance.test.ts`)
rather than as bare numbers, and carry deliberate headroom: they exist to catch an
order-of-magnitude regression on any machine, not to benchmark the host.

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
Command and query latency are accumulated separately as `LatencyMetrics { count, averageMs, peakMs,
totalMs }`. `totalMs` is retained rather than derived so averages stay exact if measurements are
later merged across processes.

`averageDispatchTime` and `peakDispatchTime` are retained as aliases of the command figures for
compatibility with the Alpha 0.0.1 surface. New consumers should read `command.*` / `query.*`.

> **Closed in Phase 2.** Query latency was measured and then discarded — the timing variable was
> computed and never read. It surfaced only when `noUnusedLocals` was enabled during the ADR-004
> migration, having been invisible for the whole of Alpha 0.0.1. The lesson is recorded in ADR-004 §9:
> a metric with no test asserting it carries information is indistinguishable from a metric that
> does not work.

### 7.1 Counters and their boundaries
| Counter | Increments when |
| :--- | :--- |
| `commandsProcessed` | a command reached the transport, whether it succeeded or not |
| `failedCommands` | the result was unsuccessful, *or* the envelope was rejected |
| `engineFailures` | an engine **threw** — not merely returned a failure |
| `rejectedDispatches` | the lifecycle guard refused the dispatch; nothing was processed |
| `failedEvents` | an event subscriber threw during delivery |
| `isolatedFailures` | any failure the kernel contained rather than propagated |

A refused dispatch is deliberately *not* counted as processed. The distinction matters: a high
`rejectedDispatches` means callers are dispatching at the wrong time, whereas a high `failedCommands`
means the work itself is failing. Collapsing them would hide both.
