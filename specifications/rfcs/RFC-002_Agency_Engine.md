# RFC-002: Agency Engine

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
