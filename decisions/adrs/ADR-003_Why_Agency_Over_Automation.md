# ADR-003: Why Agency Over Automation?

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
