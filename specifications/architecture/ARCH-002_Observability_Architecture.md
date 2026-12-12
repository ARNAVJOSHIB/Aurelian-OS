# ARCH-002: Observability Architecture

**Status:** Approved
**Version:** 1.0
**Architecture ID:** ARCH-002
**Governed by:** MSS v1.0 (§12 Principle 1), RFC-001 (§11, §12), RM-001 (§6.1), ARCH-000 (§9)

---

## 1. Scope

Governs runtime observability, metrics collection, passive health monitoring, correlation traceability, and outbound failure reporting across the Cognitive Kernel, Platform Services, Engines, and Interaction Layer.

---

## 2. Structural Design

```text
Kernel / Services / Engines
   │
   ├──► EventBus (immutable historical events with correlationId & causationId)
   ├──► KernelMetrics (on-demand inert summary: command/query LatencyMetrics, counters, memory/cpu)
   ├──► HealthMonitor (passive worst-wins component health aggregation)
   └──► FailureLog (bounded ring buffer + streaming FailureReporter seam)
```

---

## 3. Component Boundaries

* **Inert Measurement (`RFC-001 §12`):** Reading `getMetrics()`, `getHealth()`, or `failures.recent()` must never emit events, mutate counters, or schedule timers.
* **No Assumed Console (`RM-001 §6.1`):** The Kernel and Engines never write directly to `stdout`/`stderr`. Outbound diagnostics flow exclusively through `FailureLog.setReporter(...)`, attached at the Composition/Interaction host (`src/interaction/` or `src/app/`).
* **Bounded Memory Footprint:** `FailureLog` and event ring buffers enforce fixed upper bounds so sustained faults cannot trigger memory exhaustion.
* **Traceability (`MSS §25`):** Every `Command` and `Query` carries `metadata.correlationId` (and optional `causationId`). All events emitted as outcomes preserve that `correlationId`.

---

## 4. Data Flow & Communication

1. **Isolated Failures:** When an event subscriber throws, a lifecycle listener fails, an engine crashes during boot/shutdown, or a malformed engine event is intercepted, the Kernel records `{ source, message, timestamp }` in `FailureLog` and invokes any installed `FailureReporter` inside a `try/catch` guard.
2. **Engine Health Attribution:** Handled failures (`success: false`) and crashes (`crashed: true`) increment failure counters and feed `HealthMonitor` (1 failure → `Degraded`; 3 consecutive → `Unhealthy`; 1 success resets consecutive streak).
3. **Diagnostic Query Surface:** The Interaction Layer exposes health, metrics, and recent isolated failures to the `SYSTEM` UI view and logs without leaking domain state into the Kernel.

---

## 5. Security & Invariants

* **Zero Secret Leakage:** Diagnostic messages and `FailureRecord` entries capture error messages and structural identifiers (`engineId`, `source`), never raw secret keys, passphrases, or unredacted personal content.
* **Failure Reporting Must Never Escalate:** A throwing `FailureReporter` is swallowed safely so observability faults can never crash a dispatch or boot sequence.
