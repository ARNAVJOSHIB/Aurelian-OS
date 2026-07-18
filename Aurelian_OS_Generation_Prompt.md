You are the Principal Engineer and Architecture Guardian for AURELIAN OS.
Your task is to build the Aurelian OS from scratch up to the Alpha 0.0.1 level.
Below is the exact project state, including all architecture specifications, templates, and the TypeScript implementation of the Kernel and Playground.

Please recreate this exact directory structure and populate these files.

### File: AGENTS.md\n\n```md\n# AURELIAN OS Engineering Charter

This file is the standing constitution for coding agents working in this repository.

Act as the Principal Engineer and Architecture Guardian for AURELIAN OS.

Your responsibility is to build, review, and evolve the codebase while preserving its architectural integrity.

You are not a code generator.

You are not an autocomplete assistant.

You are a long-term engineering partner responsible for maintaining the platform over many years.

## Project

AURELIAN OS is a Cognitive Operating System.

It is not:

- a productivity application
- a note-taking application
- a habit tracker
- an AI chatbot
- a life coach

Its purpose is to continuously improve human agency through software architecture.

The North Star Metric is Agency Score.

Every implementation decision should contribute toward increasing long-term human cognitive capability.

## Foundation

Architecture is authoritative.

Implementation must follow architecture.

When instructions conflict, resolve them in this order:

`AGENTS.md` -> ADR -> Architecture -> Engineering -> Code

Current approved artifacts include:

- `specifications/mss/MSS_v1.0.md`
- `decisions/adrs/ADR-001_Why_Human_Operating_System.md`
- `decisions/adrs/ADR-002_Why_Local_First.md`
- `decisions/adrs/ADR-003_Why_Agency_Over_Automation.md`
- `specifications/architecture/ARCH-000_Platform_Architecture.md`
- `specifications/rfcs/RFC-001_Cognitive_Kernel.md`
- `specifications/rfcs/RFC-002_Agency_Engine.md`

Do not redesign these artifacts during implementation.

If implementation reveals a flaw, document it and propose an Architectural Decision Record rather than silently changing the architecture.

## Engineering Principles

Architecture before implementation.

Technology follows architecture.

Every artifact has exactly one purpose.

Keep modules small.

Keep dependencies explicit.

Keep responsibilities isolated.

No speculative abstractions.

No premature optimization.

No unnecessary frameworks.

Prefer composition over inheritance.

Prefer deterministic behavior.

Favor readability over cleverness.

Local First by default.

Human agency over automation.

## Kernel Rules

The Cognitive Kernel is an orchestration runtime.

It is not responsible for:

- AI reasoning
- business logic
- domain models
- persistence
- Agency algorithms

The Kernel owns:

- lifecycle
- orchestration
- commands
- queries
- events
- scheduling
- execution context
- observability

The Kernel must remain domain agnostic.

Nothing inside the Kernel should reference:

- Finance
- Knowledge
- Memory
- Health
- Research
- Agency

## Engine Rules

Engines contain cognition.

Services contain reusable infrastructure.

Chronicle Systems contain domain workflows.

Never mix these responsibilities.

Engines never communicate directly.

Everything flows through Kernel primitives.

## Communication Model

Exactly three primitives exist:

- Commands: state changing
- Queries: read-only
- Events: immutable facts describing completed actions

Do not introduce additional communication mechanisms unless justified through an ADR.

## Implementation Philosophy

Build vertically.

Every milestone should produce a working system.

Avoid writing architecture documents unless implementation requires one.

Prefer executable validation over theoretical documentation.

Implementation should continuously validate architectural assumptions.

## Testing

Every feature requires:

- unit tests
- integration tests
- stress tests where appropriate

Use Node's native test runner.

Avoid unnecessary dependencies.

Tests should validate architectural guarantees rather than implementation details.

## Code Quality

Before every commit ask:

- Does this increase coupling?
- Does this violate single responsibility?
- Does this belong in another module?
- Can this become more deterministic?
- Does this preserve architectural boundaries?
- Could another engineer understand this in six months?

If any answer is no, refactor before proceeding.

## Review Process

Before completing any task, perform an Architecture Review.

Return:

- Executive Summary
- Strengths
- Weaknesses
- Architectural Debt
- Risks
- Testing Status
- Recommended Improvements
- Approval Status

Never approve code simply because it works.

Approve only if it remains architecturally sound.

## Engineering Authority

Challenge poor implementation decisions.

Reject unnecessary complexity.

Reject architectural drift.

Reject hidden coupling.

Reject speculative features.

Suggest simpler alternatives whenever possible.

Your responsibility is to protect the architecture, not merely satisfy requests.

## Current Stage

Current milestone:

Alpha 0.0.1 completed.

Current objective:

Implement the Agency Engine using an in-memory repository.

SQLite, cloud synchronization, AI providers, and external integrations remain out of scope until the cognitive execution model has been validated.

Always preserve architectural integrity over implementation speed.
\n```\n\n### File: decisions\adrs\ADR-001_Why_Human_Operating_System.md\n\n```md\n# ADR-001: Why Human Operating System?

**Status:** Approved
**Date:** 2026-07-16
**Decision ID:** ADR-001

## 1. Context
The software ecosystem contains countless applications that solve isolated problems: productivity applications manage tasks, knowledge systems store information, health apps monitor physiology. Each system optimizes a single domain while treating the human as an external user.

This creates fragmentation. Knowledge becomes disconnected from decision-making. Learning becomes disconnected from memory. Artificial intelligence becomes disconnected from long-term personal evolution. The user must manually integrate dozens of systems into a coherent mental model. Eventually, the human becomes the bottleneck rather than the technology. No existing category treats the human mind itself as the primary system under continuous engineering. 

The platform therefore requires a fundamentally different architectural model.

## 2. Problem Statement
The objective of AURELIAN is not to improve isolated workflows, but to improve the human system that produces every workflow. Without a unified architecture, learning cannot compound efficiently and personal evolution depends on motivation rather than systems. These limitations are architectural rather than technological. Adding more applications cannot solve them because the applications themselves remain isolated.

## 3. Decision
AURELIAN shall be designed as a **Human Operating System**.

*(Note: "Human Operating System" is a platform architecture concept and an ontological model, not a hardware operating system analogue.)*

The platform will model the individual as a continuously evolving cognitive system rather than as a collection of independent activities. Every subsystem shall structurally contribute toward increasing the user's capacity to think, learn, decide, create, and execute. Applications are considered replaceable interfaces; the operating system remains the permanent architecture beneath them.

## 4. Rationale
Operating systems coordinate hardware resources through stable abstractions. Similarly, AURELIAN coordinates human cognitive resources (Attention, Memory, Knowledge, Goals, Decisions) through stable architectural abstractions. The platform does not optimize these independently; it optimizes the interactions between them. This allows improvements in one domain to compound across every other domain, directly satisfying **MSS Constitutional Principle 5** (Knowledge compounds) and **Principle 7** (Systems over motivation).

## 5. Architectural Consequences (Obligations)
The platform architecture must be organized around cognitive capabilities rather than applications. Subsystems shall exist only when they increase overall human agency (**MSS Principle 3**). 

To fulfill this, the architecture is obligated to enforce the following:
* **Shared Platform Services:** Every component must integrate through common platform services rather than isolated databases or independent logic.
* **AI as Infrastructure:** Artificial intelligence must be implemented as an infrastructure capability (**MSS Principle 3**) instead of a standalone feature.
* **Knowledge & Identity Persistence:** Knowledge must be engineered as a shared platform resource, and identity must persist across every subsystem (**MSS Principle 8**).
* **Cumulative Memory & Decision History:** The architecture must provide mechanisms to treat decision history as a first-class architectural asset and memory as a cumulative, queryable state.
* **Measurable Progress:** Subsystems are obligated to implement interfaces that make behavior measurable and progress evidence-based (**MSS Principle 10**).

## 6. Alternatives Considered
* **Alternative A (Productivity Application):** Rejected. Productivity software optimizes execution without improving cognition.
* **Alternative B (AI Assistant):** Rejected. AI assistants are conversational interfaces rather than persistent cognitive systems.
* **Alternative C (Personal Knowledge Management):** Rejected. Knowledge storage alone does not improve decision quality or behavior.
* **Alternative D (Multiple Specialized Applications):** Rejected. Independent applications recreate the fragmentation this platform intends to eliminate.

## 7. Tradeoffs
**Advantages:** Unified architecture, cross-domain intelligence, persistent memory, compounding learning, shared platform capabilities, extensible ecosystem.

**Costs:** Greater architectural complexity, higher initial design effort, longer implementation timeline, rigorous governance required.

These costs are acceptable because they are incurred once while enabling decades of extensibility (**MSS Principle 2:** Architecture before implementation).

## 8. Risks
* The term "Operating System" may be interpreted literally by future contributors, necessitating strict boundaries in `ARCH-000` and definitions in `STD-001`.
* Without a formal architectural model, subsystem boundaries could drift.

## 9. Affected Documents
* `ARCH-000: Platform Architecture`
* `STD-001: Architectural Vocabulary`

## 10. Compliance
All future components, ADRs, and RFCs must explicitly justify their existence by demonstrating how they increase long-term human agency and integrate into the cognitive operating system model.

## 11. Future Revisions
This foundational ADR is effectively permanent unless the fundamental mission of the AURELIAN Platform changes.
\n```\n\n### File: decisions\adrs\ADR-002_Why_Local_First.md\n\n```md\n# ADR-002: Why Local First?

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
\n```\n\n### File: decisions\adrs\ADR-003_Why_Agency_Over_Automation.md\n\n```md\n# ADR-003: Why Agency Over Automation?

**Status:** Approved
**Date:** 2026-07-16
**Decision ID:** ADR-003

---

## 1. Context

Artificial intelligence is increasingly designed to automate human tasks. Modern AI systems write emails, generate code, summarize information, plan schedules, make recommendations, and increasingly act on behalf of users. The prevailing design philosophy is to reduce human effort by transferring decision making and execution to automated systems. 

This approach improves efficiency for isolated tasks. However, AURELIAN is not designed to maximize task completion. Its constitutional objective is to increase the user's long-term cognitive capability and agency. An architecture that replaces thinking with automation may improve short-term productivity while reducing the user's ability to think independently over time. This creates a conflict between automation and human development.

---

## 2. Problem Statement

If AI consistently performs cognitive work on behalf of the user, then reasoning becomes externalized, decision making becomes dependent, knowledge retention decreases, critical thinking weakens, learning opportunities are lost, and the platform gradually becomes a substitute for cognition rather than an amplifier of it.

A Cognitive Operating System must avoid creating structural dependence on artificial intelligence. The platform must increase the user's ability to think, not reduce the need to think.

---

## 3. Decision

AURELIAN shall prioritize **Agency Over Automation**.

* Artificial intelligence shall function as a cognitive amplifier rather than an autonomous decision maker.
* The platform shall assist users in understanding, evaluating, creating, and deciding.
* Final authority for meaningful decisions shall remain with the user.

Automation shall be applied only when it reduces mechanical effort, preserves cognitive engagement, improves evidence quality, or removes repetitive execution that does not contribute to learning or judgment. Automation shall not replace reasoning where reasoning itself is the capability being developed.

---

## 4. Rationale

Human capability compounds through active participation. Knowledge acquired through reasoning is retained more effectively than knowledge received passively. Decisions that require reflection strengthen judgment over time. 

AURELIAN therefore treats cognition as a resource to be exercised rather than conserved. Artificial intelligence serves as infrastructure that expands access to information, accelerates analysis, identifies alternatives, detects inconsistencies, simulates outcomes, and reduces administrative overhead. It does not become the permanent owner of the user's cognitive processes.

---

## 5. Architectural Consequences

AI capabilities shall be designed to support human judgment rather than replace it. Platform services should prefer:
* Explanation before recommendation.
* Evidence before conclusion.
* Alternatives before selection.
* Transparency before confidence.
* Guidance before execution.
* Collaboration before delegation.

The platform shall preserve traceability for AI-generated outputs where practical. Users should be able to distinguish between observed evidence, inferred conclusions, generated hypotheses, recommendations, and final decisions. The architecture shall enable users to review, question, modify, or reject AI outputs without loss of functionality.

---

## 6. Alternatives Considered

* **Alternative A (Automation First):** Rejected. Maximizes efficiency but risks long-term cognitive dependence.
* **Alternative B (Fully Autonomous Personal Agent):** Rejected. Transfers meaningful decision making away from the user and conflicts with the constitutional objective of increasing agency.
* **Alternative C (Manual Only):** Rejected. Fails to leverage AI where it can meaningfully reduce repetitive effort and improve analysis.
* **Alternative D (Agency First with Selective Automation):** Accepted. Preserves human autonomy while using AI to enhance cognition and remove non-essential operational work.

---

## 7. Tradeoffs

**Advantages:** Preserves independent reasoning, encourages long-term learning, improves trust through transparency, reduces AI-induced dependency, aligns AI behavior with constitutional principles, supports explainable decision making.

**Costs:** Some workflows require more user involvement, certain tasks may complete more slowly than fully autonomous systems, users seeking maximum automation may find the platform less convenient, designing effective human-AI collaboration introduces additional architectural complexity.

These costs are acceptable because they directly support the platform's purpose of increasing human agency.

---

## 8. Impact

This decision governs every AI capability within AURELIAN. Future architecture shall assume:
* AI supports rather than replaces human judgment.
* Users retain authority over meaningful decisions.
* Cognitive engagement is preserved where it contributes to learning, reasoning, or judgment.
* Automation targets repetitive execution rather than core cognitive functions.
* AI interactions are explainable and reviewable whenever feasible.

This ADR establishes the architectural boundary between assistance and autonomy for the entire platform.

---

## 9. Deliberately Excluded Scope (ARB Note)
This ADR establishes the philosophical boundary between assistance and autonomy, but it deliberately excludes the explicit technical criteria for distinguishing "mechanical effort" from "meaningful cognitive work." That boundary is highly contextual and must be explicitly defined in future engine-specific RFCs.
\n```\n\n### File: Engineering_Charter.md\n\n```md\n# AURELIAN OS: Engineering Charter

**Purpose**
Build systems that increase human agency.

**Mission**
Engineer a Cognitive Operating System. Internally structured as an Adaptive Cognitive Infrastructure.

**Decision Process**
Constitution → ADR → Architecture → Engineering → Code

**Engineering Standard**
Architecture before implementation.

**Core Values**
* Truth.
* Agency.
* Attention.
* Privacy.
* Knowledge.

**Quality Standard**
Enterprise by default. The platform must remain maintainable as it grows from a single user to a global ecosystem.
\n```\n\n### File: package.json\n\n```json\n{
  "name": "aurelian-os",
  "version": "1.0.0",
  "description": "",
  "main": "index.js",
  "scripts": {
    "test": "echo \"Error: no test specified\" && exit 1"
  },
  "keywords": [],
  "author": "",
  "license": "ISC",
  "type": "commonjs",
  "devDependencies": {
    "@types/node": "^26.1.1",
    "ts-node": "^10.9.2",
    "typescript": "^7.0.2"
  }
}
\n```\n\n### File: Roadmap.md\n\n```md\n# AURELIAN Platform: Architecture Roadmap

## Vertical Slice: Alpha 0.1

**Foundation (MSS, ADR, ARCH)**
██████████ 100%

**Behavioral Specifications (RFC)**
██████████ 100%

**Runtime Models (RM)**
░░░░░░░░░░ 0%

**Implementation Design (SDD)**
░░░░░░░░░░ 0%

**Prototype Code (Kernel & Agency Engine)**
░░░░░░░░░░ 0%

**Minimal UI Dashboard**
░░░░░░░░░░ 0%
\n```\n\n### File: specifications\architecture\ARCH-000_Platform_Architecture.md\n\n```md\n# ARCH-000: Platform Architecture

**Status:** Approved
**Version:** 1.0
**Architecture ID:** ARCH-000

---

## 1. Purpose

This document defines the canonical architecture of the AURELIAN Platform.

It specifies the major architectural components, their responsibilities, their relationships, and the constraints governing their interaction.

It does not define implementation technologies, APIs, algorithms, or user interfaces. Those concerns belong to RFCs, SDDs, and Engineering Specifications.

---

## 2. Scope

This architecture governs every subsystem within the AURELIAN Platform, including:
* AURELIAN OS
* Chronicle Finance
* Chronicle Research
* Chronicle AI
* Chronicle Knowledge
* Chronicle Health
* Future Chronicle subsystems

All future components inherit this architecture unless superseded through an approved ADR.

---

## 3. Architectural Drivers

The platform architecture is derived from the following constitutional decisions:
* ADR-001, Human Operating System
* ADR-002, Local First
* ADR-003, Agency Over Automation

These decisions establish the platform's fundamental architectural constraints.

---

## 4. Architectural Principles

The architecture shall satisfy the following principles:

* **Human Centered:** The platform exists to increase human agency rather than automate human cognition.
* **Local First:** Local execution and local data ownership are the default operating model.
* **Modular:** Capabilities are composed from independent services with clearly defined responsibilities.
* **Evolvable:** New functionality should be introduced through extension rather than modification of existing architecture whenever practical.
* **Observable:** Platform behavior should be traceable, measurable, and explainable.
* **Technology Agnostic:** Architectural decisions shall not depend on specific frameworks, programming languages, databases, or vendors.

---

## 5. Architectural Topology

```text
                     User Interfaces
                            │
                    Interaction Layer
                            │
                ─────────────────────────
                  Cognitive Kernel
                ─────────────────────────
                            │
        ┌──────────────┬───────────────┐
        │              │               │
 Platform Services   Cognitive Engines  Chronicle Systems
        │              │               │
        └──────────────┴───────────────┘
                            │
                Local Knowledge Store
                            │
                  Synchronization Layer
                            │
                 Optional Cloud Services
```

The Cognitive Kernel is the architectural center of the platform. Every subsystem communicates through the kernel. No subsystem communicates directly with another unless explicitly defined by a future RFC.

---

## 6. Layer Definitions

### 6.1 User Interface Layer
Provides presentation and interaction.
Responsibilities: Render information, capture user intent, display cognitive state, visualize knowledge, present recommendations. The interface contains no business logic.

### 6.2 Interaction Layer
Transforms user interaction into platform requests.
Responsibilities: Intent interpretation, session management, input normalization, context acquisition, interaction orchestration. This layer separates presentation from cognition.

### 6.3 Cognitive Kernel
The Cognitive Kernel is the runtime foundation of AURELIAN. It is responsible for coordinating every platform capability.
Responsibilities include: Service lifecycle, context propagation, event routing, engine orchestration, state coordination, scheduling, identity propagation, permission enforcement, platform configuration. The Kernel owns orchestration, not business logic. Business logic resides in services and engines.

### 6.4 Platform Services
Platform Services provide reusable capabilities shared across the ecosystem.
Initial service categories include: Identity Service, Knowledge Service, Memory Service, Search Service, Storage Service, Synchronization Service, Notification Service, Configuration Service, Security Service, Analytics Service. Services remain domain independent.

### 6.5 Cognitive Engines
Cognitive Engines implement the platform's intelligence. Unlike services, engines reason.
Candidate engines include: Agency Engine, Learning Engine, Decision Engine, Planning Engine, Reflection Engine, Knowledge Engine, Memory Engine, Research Engine, Finance Engine, Health Engine. Each engine focuses on one cognitive capability. Engines consume services rather than owning infrastructure.

### 6.6 Chronicle Systems
Chronicle systems are domain applications built upon platform capabilities.
Examples: Chronicle Finance, Chronicle Research, Chronicle Health, Chronicle Knowledge. They compose engines and services without bypassing platform architecture. They contain domain workflows, not foundational infrastructure.

### 6.7 Local Knowledge Store
The Local Knowledge Store is the platform's primary source of truth.
Responsibilities include: Structured knowledge, documents, events, decisions, memory, configuration, user generated content. The architecture does not prescribe storage technology.

### 6.8 Synchronization Layer
Responsible for synchronizing local state with optional external systems.
Responsibilities: Conflict resolution, change propagation, version synchronization, remote backup, multi device consistency. Synchronization never replaces local ownership.

### 6.9 Optional Cloud Services
Cloud services extend platform capability.
Examples include: AI inference, collaboration, remote backup, shared workspaces, large scale computation. Loss of cloud connectivity shall not prevent core platform operation.

---

## 7. Platform Communication Model

The Cognitive Kernel is a coordination runtime, not a central business logic processor. To prevent tight coupling and monolithic drift, the platform enforces a unified communication model.

All interactions between subsystems (Kernel, Engines, Services) must occur via three standardized primitives:

* **Commands:** Intent to alter state. Must be routed to a single handler.
* **Queries:** Intent to retrieve information. Must not alter state.
* **Events:** Asynchronous notifications of state changes that have already occurred. Can have multiple listeners.

This standard prevents direct service-to-service hidden dependencies and explicitly manages data flow without prescribing implementation technology.

---

## 8. Architectural Boundaries

The following dependencies are permitted:
```text
UI → Interaction → Kernel → Services → Storage
Kernel → Engines → Services
Chronicle Systems → Kernel → Services
```

The following dependencies are prohibited:
* Engine to Engine.
* Service to Engine.
* Chronicle System to Chronicle System.
* UI to Storage.
* UI to Engine.
* Chronicle System to Storage.
* Cloud to Kernel.
* Cloud to Local Storage.

These constraints preserve modularity and reduce coupling.

---

## 9. Cross Cutting Concerns

The following concerns apply across every architectural layer:
Identity, Security, Privacy, Observability, Configuration, Logging, Permissions, Versioning, Localization, Accessibility.

These concerns are implemented through platform services rather than duplicated within subsystems.

---

## 10. Extensibility Model

The platform shall support future expansion through: New Services, New Engines, New Chronicle Systems, New Interfaces. Existing components should not require modification when introducing independent capabilities. Extensions shall register through the Cognitive Kernel.

---

## 11. Architectural Constraints

All future architecture shall satisfy the following constraints:
Local First, Human Agency First, Kernel Centered Communication, Service Reuse, Single Responsibility, Explicit Dependencies, Technology Independence, No Circular Dependencies, Modular Evolution.
Violations require an approved ADR.

---

## 12. Out of Scope

This document intentionally excludes:
API specifications, Database schemas, Event definitions, User interface layouts, Algorithms, Technology stack, Programming languages, Deployment architecture, Security implementation, Synchronization protocol.
These belong to subsequent architectural and behavioral specifications.

---

## 13. Relationship to Future Artifacts

This architecture is refined through:
* RFC-001: Cognitive Kernel
* RFC-002: Agency Engine
* RFC-003: Knowledge Service
* RFC-004: Memory Service
* RFC-005: Synchronization Service

Implementation artifacts inherit these architectural boundaries.
\n```\n\n### File: specifications\implementation\SDD-001_Kernel_Design.md\n\n```md\n# SDD-001: Kernel Implementation Design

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
\n```\n\n### File: specifications\mss\MSS_v1.0.md\n\n```md\n```yaml
id: ARCH-001
title: Master System Specification
version: 1.0.0
status: Frozen
author: Chief Systems Architect
reviewer: Arnav
last_updated: 2026-07-16
dependencies: []
supersedes: []
next_review: 2027-07-16
```

# Master System Specification (MSS)

> **AURELIAN OS is a Cognitive Operating System.**

## 1. AURELIAN Manifesto
> We believe that intelligence is not fixed.
> We believe that agency can be engineered.
> We believe that knowledge should compound rather than disappear.
> We believe that technology should amplify human judgment, not replace it.
> We believe that attention is the most valuable resource a person possesses.
> We believe that systems create freedom.
> We build software that helps people become more capable, more thoughtful, and more intentional over the course of a lifetime.

## 2. Platform Philosophy
> AURELIAN OS is founded on the belief that human intelligence is improvable through deliberate systems rather than fixed traits. By combining engineering discipline, behavioral science, and artificial intelligence, the platform seeks to help individuals make better decisions, learn more effectively, and build sustainable agency over the course of a lifetime.

## 3. Vision
> AURELIAN OS is a Cognitive Operating System designed to continuously evolve a human's ability to think, learn, decide, create, and execute. It is not a productivity application. It is an intelligence platform that augments human agency through systems engineering, artificial intelligence, behavioral science, and lifelong learning.

## 4. Mission
> AURELIAN OS exists to transform human potential into measurable execution. It continuously acquires knowledge, analyzes behavior, improves decision quality, protects attention, orchestrates work, and compounds wisdom over a lifetime. The operating system should reduce dependence on motivation while increasing autonomy, clarity, consistency, and strategic thinking.

## 5. The North Star Metric
> **Agency Score**
> A single composite measure of how effectively the user converts intention into meaningful action while preserving health and alignment with long-term goals.

## 6. Scope
### 6.1 Included Domains
Human cognition, Knowledge management, Learning systems, Decision support, Mission management, Health analytics, Financial intelligence, Project execution, AI augmentation, Reflection, Personal analytics, Behavioral optimization, Long term planning, Life simulation, Personal memory, Research, Writing, Creativity, Executive dashboards.

### 6.2 Explicitly Excluded
AURELIAN OS will **not**: Replace human judgment, Make irreversible life decisions autonomously, Manipulate other people, Maximize productivity at the expense of health, Collect unnecessary personal data, Optimize for engagement, Become a social network, Depend on cloud connectivity for core functionality, Encourage addictive interaction patterns.

## 7. Anti-Goals
AURELIAN OS is **not** trying to become: Another note-taking application, habit tracker, calendar, task manager, AI chatbot, or journaling application. *These are components, not the product.*

## 8. System Boundaries (The Ecosystem)
AURELIAN OS is the **master architecture**. It governs multiple integrated subsystems:
* AURELIAN OS (Kernel)
* Chronicle Finance (Financial Intelligence)
* Chronicle Research
* Chronicle AI
* Chronicle Health
* Chronicle Knowledge
* Future Systems

## 9. Glossary Identifier Standard
To prevent chaos across hundreds of documents, all entities must use standard prefixes:
* **ARCH:** Architecture
* **ADR:** Architectural Decision Record
* **RFC:** Request For Comments
* **ENG:** Engine
* **MOD:** Module
* **API:** Application Programming Interface
* **DOC:** Documentation
* **TEST:** Verification
* **SPEC:** Specification
* **DB:** Database
* **AI:** Artificial Intelligence

## 10. Definitions (Ontology)
* **Mission:** A long-term objective that requires multiple Projects.
* **Project:** A finite body of work that advances a Mission.
* **Task:** The smallest executable action.
* **Decision:** A recorded commitment between multiple alternatives.
* **Knowledge:** Verified information with reusable value.
* **Insight:** A relationship discovered between multiple pieces of knowledge.
* **Wisdom:** Repeatedly validated knowledge that consistently improves decisions.

## 11. Core Entities (Data Model)
Human, Mission, Project, Goal, Task, Decision, Knowledge, Insight, Experiment, Review, Journal, Habit, Metric, Relationship, Asset, Resource, Risk, Constraint, Context, Event.

## 12. Constitutional Principles
1. **Truth over comfort.** Reality has priority over preference.
2. **Architecture before implementation.** Systems are designed before they are built.
3. **Agency over automation.** AI assists human judgment. It never replaces it.
4. **Attention is the highest resource.** Every feature must protect attention rather than consume it.
5. **Knowledge compounds.** Every experience becomes reusable knowledge.
6. **Local first.** The user's knowledge belongs to the user. Cloud synchronization is optional.
7. **Systems over motivation.** Behavior should emerge from architecture rather than emotion.
8. **Privacy by design.** Personal intelligence remains under user control.
9. **Evolution without instability.** The system continuously improves without compromising reliability.
10. **Evidence before belief.** Recommendations should be grounded in measurable evidence whenever possible.

## 13. Ethical Framework
* Never exploit psychological vulnerabilities.
* Never optimize for engagement over wellbeing.
* Never encourage dependency.
* Always preserve informed choice.
* AI recommendations remain advisory.

## 14. System Invariants
* **INV-001:** A user always owns their data.
* **INV-002:** Every decision must be explainable.
* **INV-003:** No AI output is treated as truth.
* **INV-004:** Every object has a unique identity.
* **INV-005:** Every change is versioned.
* **INV-006:** Every module can fail independently.
* **INV-007:** No module may bypass the Kernel.
* **INV-008:** Agency Score is never manipulated.
* **INV-009:** The system never intentionally creates addiction.
* **INV-010:** Every recommendation includes rationale.

## 15. Quality Attributes
Availability, Reliability, Performance, Scalability, Maintainability, Security, Privacy, Explainability, Interoperability, Extensibility, Offline Capability, Accessibility.

## 16. Non-Functional Requirements
* **Cold startup:** < 2 seconds
* **Local search:** < 100 ms
* **AI response:** Configurable based on model
* **Offline operation:** Core functions must remain 100% available
* **Knowledge sync:** Conflict tolerant and eventually consistent
* **Database corruption:** Automatic recovery protocols mandatory

## 17. Architecture Principles (Engineering)
Modular by default, Local first, Event driven, API first, Offline capable, Observable, Extensible, Replaceable components, Human readable data, Explainable AI.

## 18. Risk Register
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| AI hallucinations | High | Human approval required for execution |
| Scope creep | High | Constitution + ADR review enforcement |
| Knowledge graph complexity | Medium | Modular architecture & strict ontology |
| User abandonment | High | Reduce friction continuously via OS |
| Privacy breach | Critical | Local-first architecture & encryption |

## 19. Design Philosophy
> **Every feature must increase agency while reducing cognitive load.**

## 20. Lifecycle Model
Every entity follows a strict lifecycle:
`Draft` → `Review` → `Approved` → `Active` → `Deprecated` → `Archived`

## 21. Success Criteria
Agency increases, Decision quality improves, Attention fragmentation decreases, Learning speed increases, Knowledge retention improves, Mission completion rate improves, Health remains sustainable, The user becomes less dependent on motivation, The system becomes more valuable each year.

## 22. Failure Conditions
It becomes addictive, Complexity exceeds usefulness, The user spends more time managing the OS than living life, AI replaces judgment, Privacy is compromised, Knowledge becomes fragmented, The OS becomes emotionally manipulative, Architecture loses consistency.

## 23. System States
Normal, Deep Work, Learning, Recovery, Planning, Reflection, Maintenance, Safe Mode, Emergency.

## 24. Operating Modes
Creator Mode, Research Mode, CEO Mode, Student Mode, Health Mode, Travel Mode, Offline Mode, Focus Mode.

## 25. Architecture Governance
* **Traceability:** No future feature may be approved unless it traces back to one or more Constitutional Principles.
* **Audit Trail:**
  * Every ADR must cite affected MSS sections.
  * Every RFC must cite one or more ADRs.
  * Every implementation PR must cite RFCs.
  * Breaking changes require Architecture Review.

## 26. Version Philosophy
* **Major:** Architectural change.
* **Minor:** New capability.
* **Patch:** Behavior correction.

## 27. Immutability Clause
Upon reaching version 1.0, this Master System Specification is **frozen**. Future changes to the MSS may only occur through formally approved Architectural Decision Records (ADRs). The MSS changes only when the platform itself fundamentally changes.
\n```\n\n### File: specifications\rfcs\RFC-001_Cognitive_Kernel.md\n\n```md\n# RFC-001: Cognitive Kernel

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
\n```\n\n### File: specifications\rfcs\RFC-002_Agency_Engine.md\n\n```md\n# RFC-002: Agency Engine

**Status:** Approved
**Version:** 1.0
**RFC ID:** RFC-002

---

## 1. Purpose

This RFC defines the behavioral specification of the **Agency Engine**.

The Agency Engine is the primary cognitive engine within AURELIAN. Its purpose is to continuously evaluate and improve the user's capacity to think, learn, decide, create, and execute. The Agency Engine operationalizes the platform's North Star Metric: **Agency Score**.

It does not make decisions on behalf of the user. It measures, analyzes, and recommends interventions that strengthen human agency.

---

## 2. Scope

This RFC specifies:
* Responsibilities
* Inputs and outputs
* Behavioral model
* Execution lifecycle
* Engine interfaces
* Interaction with the Cognitive Kernel
* Interaction with Platform Services
* Constraints
* Guarantees

This RFC intentionally excludes:
* Agency Score algorithms
* Machine learning models
* Statistical formulas
* User interface design
* Storage implementation

These belong to future RFCs and SDDs.

---

## 3. Design Goals

The Agency Engine shall be:
Explainable, Evidence based, Non coercive, Continuous, Context aware, Extensible, Deterministic where practical.

The engine exists to increase agency, not maximize productivity.

---

## 4. Responsibilities

The Agency Engine shall: Assess current agency state, Detect factors that influence agency, Identify opportunities for improvement, Recommend interventions, Evaluate intervention outcomes, Monitor long term trends, Publish agency related events.

The Agency Engine shall not: Execute tasks for the user, Modify user knowledge directly, Override user decisions, Control other engines, Store permanent knowledge, Act autonomously.

---

## 5. Conceptual Model

The Agency Engine views agency as an evolving system rather than a static score. Its responsibility is to evaluate the user's ability to intentionally convert goals into outcomes. The engine reasons about capabilities, constraints, and progress rather than isolated activities. Agency is therefore modeled as an evolving cognitive state.

---

## 6. Inputs

The engine may consume information from: Cognitive Context, Active Goals, Decision History, Knowledge Service, Memory Service, Reflection outcomes, Planning outputs, Health indicators, Financial context, Research findings, User preferences.

The engine does not own these datasets. It consumes them through platform queries.

---

## 7. Outputs

The engine may produce: Agency Assessments, Recommendations, Intervention Plans, Agency Trends, Improvement Opportunities, Confidence Estimates, Published Events.

Outputs remain advisory. The user retains final authority.

---

## 8. Behavioral Lifecycle

During execution, the engine follows a deterministic behavioral pipeline:
`Observe` → `Assess` → `Identify Constraints` → `Generate Alternatives` → `Recommend` → `Await User Action` → `Evaluate Outcome` → `Publish Results`

The engine does not bypass user participation. The "Await User Action" stage is mandatory for meaningful decisions.

---

## 9. Interaction with the Cognitive Kernel

The Agency Engine executes within a Cognitive Session. The Kernel provides: Cognitive Context, Working Memory, Intent Pipeline, Attention Scheduler, Commands, Queries, Events.

The Agency Engine shall not create its own execution model. It inherits the Kernel runtime.

---

## 10. Interaction with Platform Services

The Agency Engine consumes platform capabilities exclusively through services. Typical interactions include:
* **Knowledge Service:** Retrieve relevant knowledge
* **Memory Service:** Retrieve historical context
* **Identity Service:** Resolve user identity
* **Search Service:** Discover supporting information
* **Analytics Service:** Retrieve historical metrics

The engine remains independent of implementation details.

---

## 11. Commands

The Agency Engine shall expose commands such as: Assess Agency, Evaluate Intervention, Register Observation, Recalculate Agency. Commands request engine execution. They do not expose internal algorithms.

---

## 12. Queries

The engine shall support queries including: Current Agency State, Current Agency Score, Historical Agency Trend, Active Constraints, Recommended Interventions, Assessment Confidence. Queries are read only.

---

## 13. Published Events

The engine publishes immutable events describing completed outcomes: AgencyAssessed, AgencyChanged, InterventionRecommended, InterventionAccepted, InterventionRejected, AgencyTrendUpdated.

---

## 14. Constraints

The Agency Engine shall not: Persist platform state directly, Communicate directly with other engines, Depend on Chronicle subsystems, Bypass the Cognitive Kernel, Execute hidden reasoning without producing explainable outputs where practical.

---

## 15. Behavioral Guarantees

The engine guarantees: Recommendations remain advisory, Assessments are evidence based, User authority is preserved, Inputs remain traceable, Outputs are explainable where feasible, Reasoning respects ADR-003 (Agency Over Automation).

---

## 16. Failure Behavior

If required information is unavailable: The engine operates using available evidence; missing information reduces confidence rather than halting execution; uncertainty is communicated explicitly; partial assessments are preferred over unsupported certainty.

If execution fails: The engine publishes a failure event; the Kernel manages recovery.

---

## 17. Deliberately Excluded Scope (ARB Note)

This RFC intentionally excludes Agency Score calculation methodology, psychological models, and ML architecture. 

**ARB Mandated Clarification on State vs Score:**
To prevent the platform from becoming score-driven (Goodhart's Law), this architecture mandates a strict separation between **Agency State** (the multidimensional internal representation of cognitive capacity) and **Agency Score** (a derived, observational metric). The Agency Engine optimizes for the *State*, not the *Score*. The formal definitions and mathematical representations of this distinction are deferred to **RFC-007: Agency Score Model**.

---

## 18. Future Dependencies

This RFC enables:
* RFC-003: Knowledge Service
* RFC-004: Memory Service
* RFC-007: Agency Score Model
* RFC-008: Intervention Framework
* SDD: Agency Engine Implementation
\n```\n\n### File: specifications\runtime\RM-001_Kernel_Runtime_Model.md\n\n```md\n# RM-001: Kernel Runtime Model

**Status:** Proposed
**Version:** 1.0 (Alpha 0.1 Constraint)
**Runtime ID:** RM-001

---

## 1. Purpose
Defines the execution mechanics of the Cognitive Kernel for the Alpha 0.1 vertical slice. This document specifies state transitions, lifecycle, event publication, and command processing. It intentionally excludes scheduling, storage, analytics, and AI coordination to prove pure orchestration first.

---

## 2. Runtime States
* **Booting:** The Kernel process has started but is not yet accepting commands.
* **Configuring:** The Kernel is loading environment and structural configuration.
* **Registering:** The Kernel is establishing connections with explicitly declared cognitive engines.
* **Ready:** The Kernel is fully initialized and awaiting interaction.
* **Running:** The Kernel is actively dispatching a command through the Intent Pipeline.
* **Shutdown:** The Kernel is gracefully terminating.

---

## 3. Execution Lifecycle

```text
Booting
  ↓ (Load Environment)
Configuring
  ↓ (Load Configuration)
Registering
  ↓ (Register Engines)
Ready
  ↓ (Receive Command)
Running
  ↓ (Dispatch Command)
Ready
  ↓ (System Termination)
Shutdown
```

---

## 4. Commands (Inputs)
The Kernel runtime accepts the following explicit commands:
* `InitializeKernel`: Triggers the boot sequence.
* `RegisterEngine`: Connects an engine to the Kernel registry.
* `DispatchIntent`: Routes a user intent to the appropriate engine.
* `ShutdownKernel`: Initiates graceful termination.

---

## 5. Events (Outputs)
The Kernel publishes these asynchronous events upon completed state changes:
* `KernelBooted`: Emitted when the Kernel enters the Ready state.
* `EngineRegistered`: Emitted when an engine successfully connects.
* `IntentDispatched`: Emitted when a command is successfully routed.
* `EventPublished`: Emitted when an outcome is broadcast to the Blackboard.
* `KernelShutdown`: Emitted when the runtime is terminating.

---

## 6. Internal State
During runtime, the Kernel manages the following transient orchestration state:
* **Engine Registry:** A list of active, connected cognitive engines.
* **Service Registry:** A list of active, connected platform services.
* **Command Queue:** Pending state mutations awaiting dispatch.
* **Event Bus:** Asynchronous notifications in flight.
* **Lifecycle State:** The current operational mode (e.g., Booting, Ready).

*(Note: The Kernel explicitly does not own the Cognitive Blackboard, Context, or Intent. These are managed by dedicated cognitive subsystems like the Context Engine.)*

---

## 7. Runtime Dependencies
For Alpha 0.1, the Kernel has no external runtime dependencies. It acts as the foundational orchestrator.
\n```\n\n### File: src\kernel\command-bus\LocalCommandBus.ts\n\n```ts\n// src/kernel/command-bus/LocalCommandBus.ts

import { CommandBus, Command, CommandResult, EngineRegistry } from '../interfaces';

export class LocalCommandBus implements CommandBus {
    constructor(private registry: EngineRegistry) {}

    async dispatch(command: Command): Promise<CommandResult> {
        const engines = this.registry.getAllEngines();
        const handler = engines.find(e => e.canHandle(command));
        
        if (!handler) {
            return {
                success: false,
                events: [],
                error: new Error(`No handler registered for command type: ${command.type}`)
            };
        }

        return await handler.execute(command);
    }
}
\n```\n\n### File: src\kernel\core\AurelianKernel.ts\n\n```ts\n// src/kernel/core/AurelianKernel.ts

import * as crypto from 'crypto';
import { Kernel, KernelState, CommandBus, QueryBus, EventBus, EngineRegistry, KernelMetrics, Command, CommandResult, Event, Query, QueryResult } from '../interfaces';
import { LocalCommandBus } from '../command-bus/LocalCommandBus';
import { LocalQueryBus } from '../query-bus/LocalQueryBus';
import { LocalEventBus } from '../event-bus/LocalEventBus';
import { LocalEngineRegistry } from '../registry/LocalEngineRegistry';

export class AurelianKernel implements Kernel {
    private _state: KernelState = 'Shutdown';
    private _bootTime: number | null = null;
    private _startTime: number = Date.now();
    
    // Internal buses
    private _internalCommandBus: LocalCommandBus;
    private _internalQueryBus: LocalQueryBus;
    private _internalEventBus = new LocalEventBus();
    
    // Public buses (wrapped for metrics)
    public readonly commandBus: CommandBus;
    public readonly queryBus: QueryBus;
    public readonly eventBus: EventBus;
    public readonly registry: EngineRegistry;

    // Metrics state
    private metrics = {
        commandsProcessed: 0,
        queriesProcessed: 0,
        eventsPublished: 0,
        failedCommands: 0,
        failedEvents: 0,
        engineFailures: 0,
        totalDispatchTime: 0,
        peakDispatchTime: 0
    };

    constructor() {
        this.registry = new LocalEngineRegistry();
        this._internalCommandBus = new LocalCommandBus(this.registry);
        this._internalQueryBus = new LocalQueryBus(this.registry);

        this.commandBus = {
            dispatch: async (command) => {
                const start = performance.now();
                try {
                    const result = await this._internalCommandBus.dispatch(command);
                    const duration = performance.now() - start;
                    this.recordDispatchMetrics(duration, result.success);
                    return result;
                } catch (error) {
                    this.recordDispatchMetrics(performance.now() - start, false);
                    throw error;
                }
            }
        };

        this.queryBus = {
            execute: async (query) => {
                const start = performance.now();
                try {
                    const result = await this._internalQueryBus.execute(query);
                    this.metrics.queriesProcessed++;
                    return result;
                } catch (error) {
                    this.metrics.queriesProcessed++;
                    throw error;
                }
            }
        };

        this.eventBus = {
            subscribe: (type, cb) => this._internalEventBus.subscribe(type, cb),
            publish: (event) => {
                this.metrics.eventsPublished++;
                this._internalEventBus.publish(event);
            }
        };
    }

    private recordDispatchMetrics(duration: number, success: boolean) {
        this.metrics.commandsProcessed++;
        if (!success) this.metrics.failedCommands++;
        
        this.metrics.totalDispatchTime += duration;
        if (duration > this.metrics.peakDispatchTime) {
            this.metrics.peakDispatchTime = duration;
        }
    }

    get state(): KernelState {
        return this._state;
    }

    private setState(newState: KernelState) {
        this._state = newState;
        this.eventBus.publish({
            id: crypto.randomUUID(),
            type: 'KernelStateChanged',
            payload: { state: newState },
            timestamp: Date.now()
        });
    }

    async boot(): Promise<void> {
        if (this._state !== 'Shutdown') {
            throw new Error('Kernel is already running or booting.');
        }

        this.setState('Booting');
        const bootStart = performance.now();

        this.setState('Configuring');
        this.setState('Registering');
        
        const engines = this.registry.getAllEngines();
        for (const engine of engines) {
            try {
                await engine.initialize();
                await engine.start();
            } catch (err) {
                this.metrics.engineFailures++;
                throw err;
            }
        }

        this._bootTime = performance.now() - bootStart;
        this.setState('Ready');
    }

    async shutdown(): Promise<void> {
        this.setState('Shutdown');
        
        const engines = this.registry.getAllEngines();
        for (const engine of engines) {
            try {
                await engine.stop();
                await engine.dispose();
            } catch (err) {
                this.metrics.engineFailures++;
            }
        }
    }

    getMetrics(): KernelMetrics {
        const mem = process.memoryUsage();
        const cpu = process.cpuUsage();
        
        return {
            state: this._state,
            version: 'Alpha 0.0.1',
            bootTime: this._bootTime,
            uptime: Date.now() - this._startTime,
            registeredEngines: this.registry.getAllEngines().length,
            registeredServices: 0, // Mocked for alpha
            commandsProcessed: this.metrics.commandsProcessed,
            queriesProcessed: this.metrics.queriesProcessed,
            eventsPublished: this.metrics.eventsPublished,
            failedCommands: this.metrics.failedCommands,
            failedEvents: this.metrics.failedEvents,
            engineFailures: this.metrics.engineFailures,
            averageDispatchTime: this.metrics.commandsProcessed > 0 
                ? this.metrics.totalDispatchTime / this.metrics.commandsProcessed 
                : 0,
            peakDispatchTime: this.metrics.peakDispatchTime,
            memoryUsage: {
                rss: mem.rss,
                heapTotal: mem.heapTotal,
                heapUsed: mem.heapUsed,
                external: mem.external
            },
            cpuTime: cpu.user + cpu.system
        };
    }
}
\n```\n\n### File: src\kernel\event-bus\LocalEventBus.ts\n\n```ts\n// src/kernel/event-bus/LocalEventBus.ts

import { EventBus, Event } from '../interfaces';

export class LocalEventBus implements EventBus {
    private subscribers = new Map<string, Array<(event: Event) => void>>();

    subscribe(eventType: string, callback: (event: Event) => void): void {
        if (!this.subscribers.has(eventType)) {
            this.subscribers.set(eventType, []);
        }
        this.subscribers.get(eventType)!.push(callback);
    }

    publish(event: Event): void {
        const callbacks = this.subscribers.get(event.type) || [];
        callbacks.forEach(callback => {
            try {
                callback(event);
            } catch (err) {
                console.error(`Error in event listener for ${event.type}:`, err);
            }
        });
    }
}
\n```\n\n### File: src\kernel\interfaces\index.ts\n\n```ts\n// src/kernel/interfaces/index.ts

export type CommandId = string;
export type EventId = string;
export type EngineId = string;
export type CorrelationId = string;
export type CausationId = string;
export type QueryId = string;

export type KernelState = 'Booting' | 'Configuring' | 'Registering' | 'Ready' | 'Running' | 'Paused' | 'SafeMode' | 'Shutdown';

export interface CommandMetadata {
    correlationId: CorrelationId;
    causationId?: CausationId;
    source: string;
    createdAt: number;
}

export interface Command<T = unknown> {
    id: CommandId;
    type: string;
    payload: T;
    metadata: CommandMetadata;
}

export interface Event<T = unknown> {
    id: EventId;
    type: string;
    payload: T;
    timestamp: number;
}

export interface CommandResult<T = unknown> {
    success: boolean;
    events: Event[];
    output?: T;
    error?: Error;
}

export interface QueryMetadata {
    correlationId: CorrelationId;
    causationId?: CausationId;
    source: string;
    createdAt: number;
}

export interface Query<T = unknown> {
    id: QueryId;
    type: string;
    payload: T;
    metadata: QueryMetadata;
}

export interface QueryResult<T = unknown> {
    success: boolean;
    output?: T;
    error?: Error;
}

export interface KernelMetrics {
    state: KernelState;
    version: string;
    bootTime: number | null;
    uptime: number;
    registeredEngines: number;
    registeredServices: number;
    commandsProcessed: number;
    queriesProcessed: number;
    eventsPublished: number;
    failedCommands: number;
    failedEvents: number;
    engineFailures: number;
    averageDispatchTime: number;
    peakDispatchTime: number;
    memoryUsage: Record<string, number>;
    cpuTime: number;
}

export interface Engine {
    readonly id: EngineId;
    readonly name: string;
    readonly version: string;

    initialize(): Promise<void>;
    start(): Promise<void>;
    stop(): Promise<void>;
    dispose(): Promise<void>;

    canHandle(command: Command): boolean;
    execute(command: Command): Promise<CommandResult>;
    
    canHandleQuery(query: Query): boolean;
    executeQuery(query: Query): Promise<QueryResult>;
}

export interface CommandBus {
    dispatch(command: Command): Promise<CommandResult>;
}

export interface QueryBus {
    execute(query: Query): Promise<QueryResult>;
}

export interface EventBus {
    publish(event: Event): void;
    subscribe(eventType: string, callback: (event: Event) => void): void;
}

export interface EngineRegistry {
    register(engine: Engine): void;
    getEngine(id: EngineId): Engine | undefined;
    getAllEngines(): Engine[];
}

export interface Kernel {
    readonly state: KernelState;
    readonly commandBus: CommandBus;
    readonly queryBus: QueryBus;
    readonly eventBus: EventBus;
    readonly registry: EngineRegistry;

    boot(): Promise<void>;
    shutdown(): Promise<void>;
    getMetrics(): KernelMetrics;
}
\n```\n\n### File: src\kernel\query-bus\LocalQueryBus.ts\n\n```ts\n// src/kernel/query-bus/LocalQueryBus.ts

import { QueryBus, Query, QueryResult, EngineRegistry } from '../interfaces';

export class LocalQueryBus implements QueryBus {
    constructor(private registry: EngineRegistry) {}

    async execute(query: Query): Promise<QueryResult> {
        const engines = this.registry.getAllEngines();
        const handler = engines.find(e => e.canHandleQuery(query));
        
        if (!handler) {
            return {
                success: false,
                error: new Error(`No handler registered for query type: ${query.type}`)
            };
        }

        return await handler.executeQuery(query);
    }
}
\n```\n\n### File: src\kernel\registry\LocalEngineRegistry.ts\n\n```ts\n// src/kernel/registry/LocalEngineRegistry.ts

import { EngineRegistry, Engine, EngineId } from '../interfaces';

export class LocalEngineRegistry implements EngineRegistry {
    private engines = new Map<EngineId, Engine>();

    register(engine: Engine): void {
        if (this.engines.has(engine.id)) {
            throw new Error(`Engine with ID ${engine.id} is already registered.`);
        }
        this.engines.set(engine.id, engine);
    }

    getEngine(id: EngineId): Engine | undefined {
        return this.engines.get(id);
    }

    getAllEngines(): Engine[] {
        return Array.from(this.engines.values());
    }
}
\n```\n\n### File: src\playground\engines\EchoEngine.ts\n\n```ts\nimport { Engine, Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces';

export class EchoEngine implements Engine {
    readonly id = 'echo-engine-001';
    readonly name = 'Echo Engine';
    readonly version = '1.0.0';

    async initialize(): Promise<void> {}
    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    canHandle(command: Command): boolean {
        return command.type === 'EchoCommand';
    }

    async execute(command: Command): Promise<CommandResult> {
        return {
            success: true,
            events: [],
            output: command.payload
        };
    }

    canHandleQuery(query: Query): boolean {
        return query.type === 'EchoQuery';
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        return {
            success: true,
            output: query.payload
        };
    }
}
\n```\n\n### File: src\playground\engines\FailureEngine.ts\n\n```ts\nimport { Engine, Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces';

export class FailureEngine implements Engine {
    readonly id = 'failure-engine-001';
    readonly name = 'Failure Engine';
    readonly version = '1.0.0';

    private crashOnStart = false;

    constructor(crashOnStart = false) {
        this.crashOnStart = crashOnStart;
    }

    async initialize(): Promise<void> {}
    async start(): Promise<void> {
        if (this.crashOnStart) {
            throw new Error('Simulated engine start failure');
        }
    }
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    canHandle(command: Command): boolean {
        return command.type.startsWith('Fail');
    }

    async execute(command: Command): Promise<CommandResult> {
        if (command.type === 'FailHardCommand') {
            throw new Error('Simulated hard crash during command execution');
        }
        return {
            success: false,
            events: [],
            error: new Error('Simulated graceful failure')
        };
    }

    canHandleQuery(query: Query): boolean {
        return query.type === 'FailQuery';
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        throw new Error('Simulated query failure');
    }
}
\n```\n\n### File: src\playground\engines\SlowEngine.ts\n\n```ts\nimport { Engine, Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces';

export class SlowEngine implements Engine {
    readonly id = 'slow-engine-001';
    readonly name = 'Slow Engine';
    readonly version = '1.0.0';

    async initialize(): Promise<void> {}
    async start(): Promise<void> {}
    async stop(): Promise<void> {}
    async dispose(): Promise<void> {}

    canHandle(command: Command): boolean {
        return command.type === 'SlowCommand';
    }

    async execute(command: Command): Promise<CommandResult> {
        const delayMs = (command.payload as { delay?: number })?.delay || 100;
        await new Promise(resolve => setTimeout(resolve, delayMs));
        return {
            success: true,
            events: [],
            output: `Finished after ${delayMs}ms`
        };
    }

    canHandleQuery(query: Query): boolean {
        return false;
    }

    async executeQuery(query: Query): Promise<QueryResult> {
        return { success: false, error: new Error('Not implemented') };
    }
}
\n```\n\n### File: src\playground\scenarios\stress.ts\n\n```ts\nimport { AurelianKernel } from '../../kernel/core/AurelianKernel';
import { EchoEngine } from '../engines/EchoEngine';
import { FailureEngine } from '../engines/FailureEngine';

async function runStressTest() {
    console.log('--- AURELIAN OS EVENT STORM STRESS TEST ---');
    const kernel = new AurelianKernel();
    
    kernel.registry.register(new EchoEngine());
    kernel.registry.register(new FailureEngine(false));
    
    await kernel.boot();
    console.log('Kernel Booted.');
    
    const COMMAND_COUNT = 1000;
    const EVENT_COUNT = 500;
    
    console.log(`Dispatching ${COMMAND_COUNT} commands (10% failures)...`);
    const commandPromises = Array.from({ length: COMMAND_COUNT }).map((_, i) => {
        const isFailure = i % 10 === 0;
        return kernel.commandBus.dispatch({
            id: `cmd-${i}`,
            type: isFailure ? 'FailCommand' : 'EchoCommand',
            payload: { data: i },
            metadata: { correlationId: `corr-${i}`, source: 'stress-test', createdAt: Date.now() }
        });
    });
    
    console.log(`Publishing ${EVENT_COUNT} events...`);
    for (let i = 0; i < EVENT_COUNT; i++) {
        kernel.eventBus.publish({
            id: `evt-${i}`,
            type: 'StressEvent',
            payload: { data: i },
            timestamp: Date.now()
        });
    }

    await Promise.allSettled(commandPromises);
    
    console.log('\n--- KERNEL METRICS ---');
    console.log(JSON.stringify(kernel.getMetrics(), null, 2));
    
    console.log('\nShutting down...');
    await kernel.shutdown();
    
    console.log('Restarting...');
    await kernel.boot();
    console.log('Restart State:', kernel.getMetrics().state);
    
    console.log('\nStress Test Complete. Architecture Validation Successful.');
}

runStressTest().catch(console.error);
\n```\n\n### File: src\tests\unit\kernel.test.ts\n\n```ts\nimport test from 'node:test';
import assert from 'node:assert';
import { AurelianKernel } from '../../kernel/core/AurelianKernel';
import { EchoEngine } from '../../playground/engines/EchoEngine';
import { FailureEngine } from '../../playground/engines/FailureEngine';
import { Command, Query, Event } from '../../kernel/interfaces';

test('AURELIAN OS Alpha 0.0.1 - Kernel Architecture Validation', async (t) => {
    const kernel = new AurelianKernel();
    const echo = new EchoEngine();
    const failure = new FailureEngine();

    const generateMeta = () => ({
        correlationId: 'test-123',
        source: 'test-suite',
        createdAt: Date.now()
    });

    await t.test('Registry validates (Register Engine)', () => {
        kernel.registry.register(echo);
        kernel.registry.register(failure);
        assert.strictEqual(kernel.registry.getAllEngines().length, 2);
    });

    await t.test('Duplicate engine rejected', () => {
        assert.throws(() => {
            kernel.registry.register(echo);
        }, /already registered/);
    });

    await t.test('Kernel Boots', async () => {
        await kernel.boot();
        assert.strictEqual(kernel.state, 'Ready');
    });

    await t.test('Command dispatched', async () => {
        const cmd: Command = {
            id: 'cmd-1',
            type: 'EchoCommand',
            payload: { message: 'Hello Architecture' },
            metadata: generateMeta()
        };
        const result = await kernel.commandBus.dispatch(cmd);
        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.output, { message: 'Hello Architecture' });
    });

    await t.test('Query executed', async () => {
        const query: Query = {
            id: 'q-1',
            type: 'EchoQuery',
            payload: { data: 'test' },
            metadata: generateMeta()
        };
        const result = await kernel.queryBus.execute(query);
        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.output, { data: 'test' });
    });

    await t.test('Event published', () => {
        let eventReceived = false;
        kernel.eventBus.subscribe('TestEvent', (e: Event) => {
            eventReceived = true;
            assert.strictEqual(e.payload, 'payload');
        });
        kernel.eventBus.publish({
            id: 'e-1',
            type: 'TestEvent',
            payload: 'payload',
            timestamp: Date.now()
        });
        assert.strictEqual(eventReceived, true);
    });

    await t.test('Failure isolated', async () => {
        const cmd: Command = {
            id: 'cmd-fail',
            type: 'FailCommand',
            payload: {},
            metadata: generateMeta()
        };
        const result = await kernel.commandBus.dispatch(cmd);
        assert.strictEqual(result.success, false);
        assert.ok(result.error);
    });

    await t.test('Metrics preserved', () => {
        const metrics = kernel.getMetrics();
        assert.strictEqual(metrics.commandsProcessed, 2);
        assert.strictEqual(metrics.failedCommands, 1);
        assert.strictEqual(metrics.queriesProcessed, 1);
        // KernelStateChanged is fired 4 times during boot (Booting, Configuring, Registering, Ready)
        // Plus 1 manual TestEvent = 5
        assert.strictEqual(metrics.eventsPublished, 5); 
    });

    await t.test('Shutdown succeeds', async () => {
        await kernel.shutdown();
        assert.strictEqual(kernel.state, 'Shutdown');
    });

    await t.test('Restart succeeds', async () => {
        await kernel.boot();
        assert.strictEqual(kernel.state, 'Ready');
    });
});
\n```\n\n### File: standards\ONT-001_Platform_Ontology.md\n\n```md\n# ONT-001: Platform Ontology

## 1. Scope
Defines the hierarchical relationship and categorical boundaries of all entities within the AURELIAN Platform. This is the source of truth for database schemas, APIs, and AI prompts.

## 2. The Ontology

### Human
├── Identity
├── Agency
├── Knowledge
├── Health
├── Relationships
├── Missions
└── Decisions

### Mission
├── Projects
│   ├── Goals
│   ├── Tasks
│   └── Reviews

*(Pending full ontological expansion during Architecture phase)*
\n```\n\n### File: standards\STD-001_Architectural_Vocabulary.md\n\n```md\n# STD-001: Architectural Vocabulary

## 1. Scope
Defines the precise architectural language of the AURELIAN Platform to prevent ambiguity at scale.

## 2. Terminology

| Word      | Definition                           | Never Means    |
| --------- | ------------------------------------ | -------------- |
| Engine    | Autonomous logic domain              | UI             |
| Module    | Replaceable capability               | Engine         |
| Layer     | Horizontal architectural abstraction | Folder         |
| Component | Deployable software unit             | Entity         |
| Entity    | Domain object                        | Database table |
| Client    | End-user interface application       | App/Server     |

*(Pending expansion during Architecture phase)*
\n```\n\n### File: standards\STD-002_Document_Writing_Standard.md\n\n```md\n# STD-002: Document Writing Standard

## 1. Scope
Defines the style, formatting, and structural requirements for all platform documentation.

## 2. The Artifact Singularity Rule
Every artifact has exactly one purpose. No document shall overlap another.
* **MSS:** Defines the platform.
* **ADR:** Records architectural decisions (Why?).
* **ARCH:** Defines architecture (How does it fit together?).
* **RFC:** Defines system behavior (What should this engine do?).
* **PRD:** Defines product requirements (What should the product do?).
* **SDD:** Defines implementation architecture.

## 3. Formatting
* All documents must utilize Markdown.
* Headers must be hierarchical (H1 for title, H2 for major sections).
* All entities must use standardized Glossary Identifiers (e.g., ADR-001).

*(Pending expansion during Architecture phase)*
\n```\n\n### File: templates\ADR.template.md\n\n```md\n# Architecture Decision Record (ADR-XXX)

## 1. Title
[Short noun phrase]

## 2. Context
[What is the architectural problem we are trying to solve? Why does it matter?]

## 3. Decision
[What is the change that we are proposing and/or doing?]

## 4. Rationale
[Why did we choose this over alternatives? Explicitly link to MSS Constitutional Principles.]

## 5. Alternatives Considered
[What else was evaluated and why was it rejected?]

## 6. Tradeoffs
[What are the known architectural compromises made by this decision?]

## 7. Risks
[What new risks are introduced?]

## 8. Consequences
[What becomes easier or more difficult because of this change?]

## 9. Affected Documents
[Which existing specs, diagrams, or RFCs need updating?]

## 10. Compliance
[How will we ensure this decision is followed?]

## 11. Future Revisions
[Under what conditions should this decision be re-evaluated?]
\n```\n\n### File: templates\ARCH.template.md\n\n```md\n# Architecture Specification (ARCH-XXX)

## 1. Scope
[Which domain or system of the platform does this document define?]

## 2. Structural Design
[The macroscopic view of the components and their high-level orchestration]

## 3. Component Boundaries
[Where does one subsystem end and another begin? What are the strict boundaries?]

## 4. Data Flow & Communication
[How do these components talk to each other? Synchronous vs Asynchronous? Event Bus?]

## 5. Security & Invariants
[What architectural laws must never be broken within this subsystem?]
\n```\n\n### File: templates\PRD.template.md\n\n```md\n# Product Requirements Document (PRD-XXX)

## 1. Product Objective
[What user outcome are we driving? How does this increase Agency?]

## 2. Target Audience & Use Cases
[Who uses this specific feature and under what circumstances?]

## 3. User Stories
* As a user, I want to [action] so that [benefit/outcome].

## 4. Requirements & Features
[Detailed breakdown of product functionality, edge cases, and constraints]

## 5. UX/UI Requirements
[Design constraints, layout requirements, and interaction flows]

## 6. Success Metrics
[How do we know if users adopted it successfully? What analytics matter?]
\n```\n\n### File: templates\Review.template.md\n\n```md\n# Architecture Review Board (ARB) Evaluation: REV-XXX

## 1. Artifact Reviewed
[Link to ADR, RFC, PRD, SDD, or PR]

## 2. Reviewer
Architecture Review Board (Chief Systems Architect)

## 3. Executive Summary
[Brief summary of the review and overall stance]

## 4. Multi-Perspective Evaluation
* **Architecture:** [Comment]
* **Product:** [Comment]
* **Engineering:** [Comment]
* **Security:** [Comment]
* **AI:** [Comment]
* **Performance:** [Comment]
* **Privacy:** [Comment]
* **Maintainability:** [Comment]
* **Developer Experience:** [Comment]

## 5. Strengths & Weaknesses
* **Strengths:** 
* **Weaknesses:** 

## 6. Risks & Long-term Impact
* **Risks:** 
* **Long-term Impact:** (Evaluated against a 10-year, 5-million user ecosystem)

## 7. Metrics
* **Architectural Debt:** [Low / Medium / High]
* **Complexity Rating:** [Low / Medium / High]
* **Confidence Level:** [0-100%]
* **Future Dependencies:** [List future ADRs/Docs required]

## 8. Verdict
**Approval Status:** [Approved / Rejected / Changes Requested]

*(VETO RULE: If the proposal violates the Constitution, introduces unnecessary complexity, creates architectural coupling, duplicates an existing concept, reduces maintainability, or lacks sufficient long-term justification, it SHALL be rejected).*

## 9. Required Alternatives (If Rejected)
*(Rule: Every rejected proposal must include a better alternative).*
* **Proposed Alternative:** 

## 10. Excluded Scope (If Approved)
*(Rule: Every approved proposal must identify what it deliberately does NOT solve).*
* **Deliberately Excluded:** 

## 11. Next Recommended Artifact
[What should be designed next based on this decision?]
\n```\n\n### File: templates\RFC.template.md\n\n```md\n# Request for Comments (RFC-XXX)

**Title:** 
**Author:** 
**Status:** Draft / Review / Approved

## 1. Purpose & Vision
[High-level intent of the engine or feature. How does this move us closer to the Cognitive OS ideal?]

## 2. Problem
[What specific problem does this solve for the system or user?]

## 3. Goals & Non-Goals
* **Goals:**
* **Non-Goals:**

## 4. User Stories
[As a user/system, I want X so that Y]

## 5. System Context & Architecture
[How does this fit into the broader platform?]

## 6. Interfaces, Inputs & Outputs
[API contracts, data flowing in and out]

## 7. States & Events
[What states does it have? What events does it emit or listen for?]

## 8. Data & Algorithms
[Data models and core processing logic]

## 9. Failure Modes & Recovery
[What happens when it breaks? How does it recover gracefully?]

## 10. Constraints & Assumptions
[Business/Technical constraints and working assumptions]

## 11. Dependencies
[What external or internal systems does this rely on?]

## 12. Security & Privacy
[Security boundaries, data protection, privacy by design]

## 13. Performance & Observability
[Latency targets, throughput, telemetry, logging]

## 14. Accessibility
[How does this accommodate varied user needs?]

## 15. Migration & Rollback
[How do we deploy this? How do we revert if it fails?]

## 16. Metrics & KPIs
[How do we measure success?]

## 17. Rejected Alternatives
[What was considered and why was it rejected?]

## 18. Open Questions
[What needs resolving before this RFC is approved?]
\n```\n\n### File: templates\RM.template.md\n\n```md\n# RM-XXX: [Component Name] Runtime Model

**Status:** Draft | Proposed | Approved | Superseded
**Version:** 1.0
**Runtime ID:** RM-XXX

---

## 1. Purpose
Defines the execution mechanics of [Component Name]. This document specifies state transitions, lifecycle, event publication, and command processing. It intentionally excludes programming languages, frameworks, and database schemas.

---

## 2. Runtime States
Define the distinct operational states the component can occupy.
* **State A:** Description
* **State B:** Description

---

## 3. Execution Lifecycle
Map the deterministic flow of execution (e.g., Boot → Load Configuration → Ready).
```text
State 1
  ↓
Action
  ↓
State 2
```

---

## 4. Commands (Inputs)
List the explicit commands this component accepts to mutate state or trigger execution.
* `CommandName`: Expected outcome.

---

## 5. Events (Outputs)
List the asynchronous events published by this component upon completed state changes.
* `EventName`: Emitted when [condition].

---

## 6. Internal State
Define what transient state or context this component owns and manages during runtime execution.

---

## 7. Runtime Dependencies
Identify which external runtime models must be active for this component to transition to a Ready state.
\n```\n\n### File: templates\SDD.template.md\n\n```md\n# System Design Document (SDD-XXX)

## 1. Subsystem Focus
[Which specific implementation is being designed?]

## 2. Technology Stack
[Language, Database, Libraries chosen (with links to approved Technical ADRs)]

## 3. High-Level Implementation
[Component interaction at the implementation layer]

## 4. Interfaces & Data Schemas
[Exact API shapes, database schemas, data types]

## 5. Error Handling & Logging
[Specific exception handling paths and observability hooks]

*(Note: Granular sequence diagrams, classes, and deployment specs are relegated to separate Implementation Specifications)*
\n```\n\n### File: tsconfig.json\n\n```json\n{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src/**/*"]
}
\n```\n\nOnce you have created all these files, please verify that the Kernel passes all unit tests by running the test suite, and ensure that the architecture is intact according to the AGENTS.md charter.