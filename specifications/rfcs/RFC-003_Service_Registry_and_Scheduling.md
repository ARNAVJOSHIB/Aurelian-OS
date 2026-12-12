# RFC-003: Service Registry, Platform Services, and Attention Scheduling

**Status:** Approved
**Version:** 1.0
**RFC ID:** RFC-003
**Governed by:** ARCH-000 (§6.4, §7, §8), RFC-001 (§5, §9, §10), RM-001 (§8.2), ADR-004

---

## 1. Purpose & Vision

Closes the two runtime gaps deferred from `RM-001 §8.2` (`ServiceRegistry` and `Attention CommandQueue`) and defines the canonical **Platform Service** contracts (`RFC-001 §9`, `RFC-002 §10`) so multiple cognitive engines share infrastructure without violating `ARCH-000 §8` (zero engine-to-engine coupling).

---

## 2. Problem

Alpha 0.1 hosted a single engine (`AgencyEngine`) with direct concurrent dispatch and injected `InMemoryRepository` stores. Scaling to multiple Phase 3 engines requires:
1. A formal **Service Registry** initialized before engines (`RFC-001 §9`: Services register and start before Engines).
2. A deterministic **Attention-Governed Command Queue** (`RFC-001 §5, §10`, `MSS Principle 4`) that schedules command execution by priority and attention policy rather than unconstrained arrival order.
3. Explicit Kernel lifecycle support for `Service` initialization/disposal and runtime inspection of `registeredServices`.

---

## 3. Goals & Non-Goals

* **Goals:**
  * Define the `PlatformService` lifecycle contract (`id`, `name`, `version`, `capabilities`, `initialize`, `start`, `stop`, `dispose`).
  * Implement `LocalServiceRegistry` on `AurelianKernel` (`kernel.services`), accurately reporting `registeredServices` in `KernelMetrics` and component health in `KernelHealth`.
  * Boot services strictly **before** engines during `Registering` and stop engines strictly **before** services during `shutdown()` (`RFC-001 §9`).
  * Implement an **Attention Command Queue** (`AttentionScheduler` / `CommandQueue`) inside the Kernel orchestration boundary with deterministic priority tiers (`critical | focused | normal | background`), bounded concurrency, and focus-mode gating.
* **Non-Goals:**
  * Distributed service discovery across network nodes (deferred to Phase 12).
  * Domain business logic inside the Kernel (attention scheduling policy is parameterized via domain-agnostic priority metadata and focus-gate state).

---

## 4. Interfaces & Contracts

### 4.1 Platform Service Contract
```text
PlatformService:
  readonly id: ServiceId
  readonly name: string
  readonly version: string
  readonly dependencies: readonly ServiceId[]
  initialize(): Promise<void>
  start(): Promise<void>
  stop(): Promise<void>
  dispose(): Promise<void>
```
During `Validating`, the Kernel verifies every declared `service.dependencies` entry is present in `serviceRegistry`; unresolved dependencies transition the Kernel into `SafeMode` (`RFC-001 §6`).

### 4.2 Attention-Governed Command Queue (`CommandMetadata.priority`)
`CommandMetadata` gains optional scheduling hints (all optional so existing Alpha 0.0.1/0.1 callers remain 100% compatible):
* `priority?: 'critical' | 'focused' | 'normal' | 'background'` (default `'normal'`).
* When the Kernel attention gate is set to focus-protection mode (`setAttentionPolicy({ deferBackground: true })`), `'background'` commands are queued or held cleanly while `'critical'` and `'focused'` commands execute immediately, preserving user attention (`MSS Principle 4`).
* Within the same priority tier, execution is strictly FIFO.

### 4.3 Canonical Alpha 0.5 Services (`src/services/`)
* **Storage / Persistence Service (`service:storage`):** Hosts `SqliteDatabaseManager` and repository factory (`ARCH-001`).
* **Knowledge Service (`service:knowledge`):** Shared read/index query capability for `KnowledgeItem` & `KnowledgeLink` retrieval (`FTS5` / BM25).
* **Memory / History Service (`service:memory`):** Chronological episodic retrieval across observations, reflections, and decisions.
* **Analytics / Metrics Service (`service:analytics`):** Cross-horizon trend and confidence aggregation helpers.
* **AI Provider Service (`service:ai`):** Pure inference/embedding port with deterministic local provider (`Phase 7` seam).

---

## 5. Failure Modes & Recovery

* If any `PlatformService` throws during `initialize()` or `start()`, the Kernel records the failure in `FailureLog`, marks health degraded, enters `SafeMode`, and aborts transition to `Ready`.
* During `shutdown()`, engines stop and dispose first, followed by services in reverse registration order, with per-component failure isolation (`RM-001 §4.2`).

---

## 6. Compliance & Testing

* `src/tests/unit/service-registry.test.ts` and `src/tests/unit/command-queue.test.ts` verify dependency validation, boot/shutdown ordering (services before engines on boot; engines before services on shutdown), priority ordering, and focus-mode deferral of background commands.
