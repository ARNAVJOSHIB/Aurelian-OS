# RFC-001: Cognitive Kernel

**Status:** Approved
**Version:** 1.1
**RFC ID:** RFC-001

---

## 1. Purpose

This RFC defines the behavioral specification of the AURELIAN Cognitive Kernel.

The Cognitive Kernel is the runtime coordinator of the platform. It is responsible for orchestrating services, engines, and applications while preserving architectural boundaries defined in ARCH-000.

The Kernel is **not** responsible for business logic, reasoning, domain knowledge, or user interface behavior.

---

## 2. Scope

This RFC specifies:

* Kernel responsibilities
* Cognitive runtime abstractions
* Runtime lifecycle
* Communication model
* Context propagation
* Service registration
* Engine lifecycle
* Scheduling
* Event handling
* Failure behavior

Implementation technologies are intentionally excluded.

---

## 3. Design Goals

The Cognitive Kernel shall be:
Deterministic, Lightweight, Modular, Observable, Extensible, Local First, and Technology agnostic.

The Kernel coordinates the platform. It does not become the platform.

---

## 4. Responsibilities

The Kernel owns platform orchestration. Its responsibilities are limited to:
* Initialize platform components.
* Register services and engines.
* Manage runtime lifecycle.
* Route commands and queries.
* Publish events.
* Maintain cognitive execution context.
* Coordinate scheduling.
* Enforce permissions.
* Load configuration.
* Monitor component health.

The Kernel shall not:
* Store business data.
* Execute AI reasoning.
* Calculate Agency Score.
* Manage domain workflows.
* Perform knowledge inference.
* Own application state.

---

## 5. Cognitive Runtime Abstractions

Unlike conventional dependency injection containers or message buses, the Kernel provides explicit runtime primitives designed for cognitive execution.

### Cognitive Session
The bounded execution context representing a user's current interaction or task. It encapsulates the temporal lifecycle of an active workflow.

### Cognitive State
The active mental context maintained during execution. It holds the active focus, active goals, and the current boundaries of execution. Cognitive State is owned by external cognitive subsystems (e.g., a Context Engine), not the Kernel itself.

### Working Memory
A transient, short-lived information space shared across engines during a Cognitive Session.

### Cognitive Blackboard
A shared transient workspace where engines publish observations, hypotheses, and intermediate conclusions. The Blackboard is an independent subsystem; the Kernel routes messages to it but does not own its state or synchronization logic. This strict separation prevents the Kernel from accumulating domain logic.

### Intent Pipeline
The lifecycle through which user input becomes interpreted intent, planned actions, engine execution, and observable outcomes. It structures execution into explicit phases rather than relying on direct functional calls.

### Attention Scheduler
A runtime mechanism that prioritizes work according to the platform's attention preservation principle (ADR-006) rather than raw execution order.

---

## 6. Runtime Lifecycle

The Kernel progresses through a deterministic lifecycle:
`Boot` → `Configuration` → `Service Registration` → `Engine Registration` → `Validation` → `Ready` → `Running` → `Graceful Shutdown`

A failure during initialization prevents transition to **Ready**.

---

## 7. Platform Communication Model

The Kernel exposes exactly three communication primitives.

**Commands:** Request state changes. Intent based, Synchronous, Single destination, Mutating. (Examples: Create Decision, Update Goal). Returns success or failure.

**Queries:** Request information. Read only, No side effects, Deterministic, Single destination. (Examples: Retrieve Memory, Get Agency Score). Never modify state.

**Events:** Announce completed state changes. Immutable, Broadcast, Asynchronous, Historical. (Examples: GoalCreated, SessionStarted). Never request work; only describe what has already occurred.

---

## 8. Context Model

Every request executes within a Cognitive Context. The Context encapsulates the Cognitive State and Cognitive Session, containing:
* User Identity
* Session Identifier
* Time and Locale
* Permissions
* Active Goal
* Current Focus
* Working Memory References
* Correlation Identifier

Components receive context automatically. Context shall not be recreated independently.

---

## 9. Service & Engine Registration

**Services** register during startup, including: Identifier, Version, Dependencies, Exposed Commands/Queries, Published Events, Required Permissions. Services become available only after successful validation.

**Engines** register after platform services, including: Identifier, Version, Required Services, Supported Capabilities, Published Events, Configuration. Engines shall not communicate directly; all interactions occur through Kernel primitives.

---

## 10. Scheduling & Event Routing

**Scheduling:** The Kernel owns execution scheduling (Immediate, Deferred, Periodic, Background, Priority). The Attention Scheduler ensures the scheduling policy preserves user attention before maximizing throughput.

**Event Routing:** Events are published through the Kernel. The Kernel guarantees: Ordered delivery within a local runtime, immutable event payloads, delivery to every registered subscriber, and event timestamp preservation. Subscribers remain unaware of one another.

---

## 11. Error Handling & Configuration

**Error Handling:** The Kernel isolates failures. If a component fails, the Kernel records the failure, dependent requests fail gracefully, unrelated components continue operating, and execution context is preserved. Kernel failure is a critical platform failure.

**Configuration:** Loaded before service registration. Categories include Platform, Security, Engines, Services, Synchronization, AI Providers, Feature Flags. Immutable during startup.

---

## 12. Security & Observability

**Security:** The Kernel enforces authentication propagation, authorization checks, permission boundaries, service isolation, and engine isolation.

**Observability:** Provided through structured logging, event tracing, health reporting, performance metrics, and runtime diagnostics. Observability shall not modify platform behavior.

---

## 13. Constraints & Guarantees

**Constraints:** The Kernel shall not know domain models, Chronicle subsystems, Agency algorithms, Knowledge structures, Memory representation, or AI models. It coordinates components but never replaces them.

**Guarantees:** Deterministic startup, Explicit dependencies, Stable communication, Context propagation, Component isolation, Graceful degradation, Technology independence, Local First execution.

---

## 14. Out of Scope

Excludes: Service implementations, Engine algorithms, Database design, Storage technologies, Networking protocols, User interfaces, Synchronization protocol, AI implementations.

---

## 15. Future Dependencies

Enables:
* RFC-002: Agency Engine
* RFC-003: Knowledge Service
* RFC-004: Memory Service
* RFC-005: Synchronization Service
* RFC-006: Identity Service
