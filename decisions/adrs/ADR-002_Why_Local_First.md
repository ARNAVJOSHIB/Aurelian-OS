# ADR-002: Why Local First?

**Status:** Approved
**Date:** 2026-07-16
**Decision ID:** ADR-002

---

## 1. Context

AURELIAN is a Cognitive Operating System designed to become a lifelong platform for human evolution. Unlike conventional software, the platform is expected to accumulate decades of personal knowledge, decisions, behavioral patterns, creative work, health information, financial models, and cognitive history. This information represents the user's cognitive capital. Loss of access to this data materially reduces the platform's value.

Most modern software adopts a cloud-first architecture where the cloud is the primary source of truth, internet connectivity is assumed, and user data is stored on provider infrastructure. In this model, platform availability depends on external services, privacy depends on vendor policies, and long-term ownership depends on continued commercial operation. 

These assumptions conflict with the constitutional principles of AURELIAN.

---

## 2. Problem Statement

A Cognitive Operating System cannot depend on continuous availability of external infrastructure. If the platform becomes unavailable whenever internet access is lost, a cloud provider fails, pricing changes, APIs become unavailable, vendors discontinue services, or data ownership changes, then the user no longer possesses an independent cognitive system. Instead, they possess a subscription to one. 

This creates architectural dependence on systems outside the user's control. Such dependence directly reduces long-term human agency.

---

## 3. Decision

AURELIAN shall adopt a **Local First Architecture**.

* The user's device is the primary execution environment.
* The user's local data store is the primary source of truth.
* Cloud infrastructure shall be treated as an optional enhancement rather than a mandatory dependency.
* Every architectural component shall assume local execution unless a capability explicitly requires external services.
* The platform shall remain functionally useful without network connectivity.

---

## 4. Rationale

Human cognition does not cease when the internet becomes unavailable. A Cognitive Operating System should exhibit the same property. 

Local execution provides:
* User ownership of data.
* Offline availability.
* Reduced operational dependencies.
* Lower latency.
* Greater resilience.
* Improved privacy.
* Long-term portability.

Cloud services remain valuable for capabilities such as synchronization, collaboration, distributed computation, large model inference, backups, and optional intelligence services. These capabilities augment the platform rather than define it.

---

## 5. Architectural Consequences

The platform shall distinguish between:

**Core Services**
Services required for platform operation (identity, knowledge, memory, decision history, cognition engines, local search, platform configuration). Core services shall function without network connectivity.

**Augmentation Services**
Services that improve capability without affecting platform ownership (cloud synchronization, hosted AI models, remote inference, collaborative workspaces, external knowledge providers, cloud backup, third-party integrations). Loss of these services shall not prevent the platform from operating.

The architecture shall therefore separate storage, execution, synchronization, and augmentation into independent platform layers.

---

## 6. Alternatives Considered

* **Alternative A (Cloud First):** Rejected. Creates unnecessary dependence on external infrastructure.
* **Alternative B (Cloud Only):** Rejected. Violates ownership, resilience, and privacy objectives.
* **Alternative C (Hybrid with Cloud as Source of Truth):** Rejected. Local capability becomes subordinate to cloud availability.
* **Alternative D (Local First with Optional Cloud Enhancement):** Accepted. Preserves ownership while enabling distributed capabilities.

---

## 7. Tradeoffs

**Advantages:** User owns their cognitive history, offline operation, improved resilience, faster local interaction, reduced vendor lock-in, stronger privacy, easier long-term preservation, lower risk of platform abandonment.

**Costs:** More complex synchronization, device storage requirements increase, conflict resolution becomes necessary, multi-device consistency requires dedicated architecture, some AI capabilities require remote execution.

These costs are acceptable because they preserve the platform's constitutional principles (INV-001: A user always owns their data).

---

## 8. Impact

This decision affects every subsystem within AURELIAN. Future architecture shall assume:
* Local storage before cloud storage.
* Local execution before remote execution.
* Local intelligence before hosted intelligence.
* Explicit synchronization rather than implicit dependency.
* Graceful degradation when augmentation services are unavailable.

Cloud infrastructure becomes an implementation choice rather than the architectural foundation.

---

## 9. Deliberately Excluded Scope (ARB Note)
The ADR intentionally leaves unresolved how conflicts, encryption, and multi-device identity will be handled. These topics belong in later ARCH documents and specific Technical ADRs.
