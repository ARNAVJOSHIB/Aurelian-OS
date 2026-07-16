# RM-XXX: [Component Name] Runtime Model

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
