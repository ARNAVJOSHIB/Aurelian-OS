# SDD-001: Kernel Implementation Design

**Status:** Approved
**Version:** 1.0 (Alpha 0.1 Constraint)
**SDD ID:** SDD-001

---

## 1. Purpose
Defines the software design for the AURELIAN Cognitive Kernel. The Kernel's singular responsibility is orchestration. It does not calculate agency, store domain data, or process AI logic.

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

* **`Runtime`:** The root lifecycle manager.
* **`Kernel`:** The orchestrator implementing `Runtime`.
* **`Command`:** A standardized intent envelope.
* **`Event`:** A standardized historical outcome envelope.
* **`Engine`:** The contract every cognitive engine must implement to register with the Kernel.

---

## 4. Subsystem Isolation
The codebase is structured to isolate contracts from implementations.

```text
src/
└── kernel/
    ├── contracts/       (Interfaces and Types)
    ├── core/            (Kernel Implementation)
    ├── registry/        (Engine & Service Registries)
    └── bus/             (Event Bus & Command Dispatch)
```

---

## 5. Alpha 0.1 Constraints
For the Alpha 0.1 vertical slice, the Kernel relies on in-memory collections for the Registry and Event Bus. Persistent queues, cross-process IPC, and complex scheduling are deferred to prove the architecture first.
