# RM-001: Kernel Runtime Model

**Status:** Approved
**Version:** 1.1
**Runtime ID:** RM-001
**Governed by:** RFC-001 (Cognitive Kernel), ADR-004 (Zero-Dependency Node-Native Runtime)

---

## 1. Purpose
Defines the execution mechanics of the Cognitive Kernel for the Alpha 0.1 vertical slice. This document specifies state transitions, lifecycle, event publication, and command processing. It intentionally excludes scheduling, storage, analytics, and AI coordination to prove pure orchestration first.

### 1.1 Revision note (v1.0 → v1.1)
Version 1.0 diverged from both RFC-001 §6 and the implementation in three ways. All three are reconciled here:

1. **Missing states.** v1.0 omitted `Paused` and `SafeMode`, both present in the implemented `KernelState` union. They are now specified.
2. **Missing validation phase.** RFC-001 §6 mandates a `Validation` step between engine registration and `Ready`. v1.0 omitted it. It is now specified as the `Validating` state.
3. **Event vocabulary.** v1.0 §5 specified five discrete lifecycle events. The implementation publishes only a single generic `KernelStateChanged` event. §5 now specifies both: the discrete events are the normative contract, and `KernelStateChanged` is retained as a general-purpose observability signal.

Per the Engineering Charter resolution order (`AGENTS.md` → ADR → Architecture → Engineering → Code), RFC-001 governs where it and v1.0 conflicted.

---

## 2. Runtime States

| State | Meaning | Accepts commands |
| :--- | :--- | :--- |
| `Shutdown` | Terminal and initial state. No engines active. | No |
| `Booting` | Process started, runtime not yet accepting commands. | No |
| `Configuring` | Loading environment and structural configuration. | No |
| `Registering` | Establishing connections with explicitly declared engines and services. | No |
| `Validating` | Verifying that declared dependencies resolve and registered components are consistent. Required by RFC-001 §6. | No |
| `Ready` | Fully initialized and awaiting interaction. | Yes |
| `Running` | Actively dispatching a command through the Intent Pipeline. | Yes |
| `Paused` | Deliberately suspended. Registrations are retained; dispatch is refused. Used for maintenance and for the Attention Scheduler to withhold execution. | No |
| `SafeMode` | Degraded operation after a failure that prevented a clean `Ready`. Only a documented minimal subset of commands is accepted. | Restricted |

**Invariant.** `Ready`, `Running`, and `Paused` are only reachable via a successful `Validating` transition. A failure during initialization shall not permit transition to `Ready` (RFC-001 §6).

---

## 3. Execution Lifecycle

```text
Shutdown
  │ (InitializeKernel)
  ▼
Booting
  │ (Load Environment)
  ▼
Configuring
  │ (Load Configuration — immutable from this point, RFC-001 §11)
  ▼
Registering
  │ (Register Services, then Engines — RFC-001 §9 ordering)
  ▼
Validating
  ├── failure ──────────────► SafeMode
  │ (Dependencies resolved)
  ▼
Ready ◄──────────────┐
  │ (Receive Command)│
  ▼                  │
Running ─────────────┘
  │
  │ (Pause)            (Resume)
  ├──────────► Paused ──────────► Ready
  │
  │ (ShutdownKernel)
  ▼
Shutdown
```

### 3.1 Permitted transitions
`Shutdown → Booting → Configuring → Registering → Validating → {Ready, SafeMode}`
`Ready ↔ Running` · `Ready ↔ Paused` · `SafeMode → Shutdown` · `{Ready, Running, Paused, SafeMode} → Shutdown`

Any transition not listed above is illegal and shall be rejected rather than silently applied.

---

## 4. Commands (Inputs)
The Kernel runtime accepts the following explicit commands:
* `InitializeKernel`: Triggers the boot sequence.
* `RegisterEngine`: Connects an engine to the Kernel registry. Legal only in `Shutdown` or `Registering`.
* `DispatchIntent`: Routes a user intent to the appropriate engine. Legal only in `Ready` or `Running`.
* `PauseKernel` / `ResumeKernel`: Suspends and restores dispatch without discarding registrations.
* `ShutdownKernel`: Initiates graceful termination.

---

## 5. Events (Outputs)

### 5.1 Normative lifecycle events
The Kernel publishes these asynchronous events upon completed state changes:
* `KernelBooted`: Emitted when the Kernel enters the `Ready` state.
* `EngineRegistered`: Emitted when an engine successfully connects.
* `IntentDispatched`: Emitted when a command is successfully routed.
* `EventPublished`: Emitted when an outcome is broadcast to the Blackboard.
* `KernelShutdown`: Emitted when the runtime is terminating.
* `KernelEnteredSafeMode`: Emitted when validation fails and the runtime degrades.

### 5.2 Observability signal
* `KernelStateChanged`: Emitted on **every** state transition, carrying the previous and next state. This is a general observability signal, not a substitute for the events in §5.1. Subscribers requiring specific lifecycle semantics shall subscribe to §5.1 events.

> **Implementation status.** As of Alpha 0.0.1 only `KernelStateChanged` is implemented. The §5.1
> events are specified but not yet emitted. This gap is tracked in `PROGRESS.md` under Phase 2.

---

## 6. Internal State
During runtime, the Kernel manages the following transient orchestration state:
* **Engine Registry:** A list of active, connected cognitive engines.
* **Service Registry:** A list of active, connected platform services.
* **Command Queue:** Pending state mutations awaiting dispatch.
* **Event Bus:** Asynchronous notifications in flight.
* **Lifecycle State:** The current operational mode (e.g., Booting, Ready).
* **Runtime Metrics:** Counters and latency measurements for commands, queries, events, and failures.

*(Note: The Kernel explicitly does not own the Cognitive Blackboard, Context, or Intent. These are managed by dedicated cognitive subsystems like the Context Engine.)*

---

## 7. Runtime Dependencies
For Alpha 0.1, the Kernel has no external runtime dependencies. It acts as the foundational orchestrator. Per ADR-004 this is a permanent constraint, not a temporary simplification: the Kernel shall never acquire a runtime dependency.

---

## 8. Known Deviations From Implementation

Recorded so that specification and code do not drift silently. Each is tracked in `PROGRESS.md`.

| Deviation | Specified | Implemented | Resolution |
| :--- | :--- | :--- | :--- |
| Validation phase | `Validating` state required | absent; boot goes `Registering → Ready` | Phase 2 |
| Lifecycle events | six discrete events (§5.1) | only `KernelStateChanged` | Phase 2 |
| Transition legality | illegal transitions rejected (§3.1) | `shutdown()` sets state before stopping engines; no guard | Phase 2 |
| Pause / Resume | `PauseKernel`, `ResumeKernel` | absent | Phase 2 |
| Safe Mode entry | on validation failure | absent; boot failure throws | Phase 2 |
| Query latency | part of Runtime Metrics (§6) | not measured | Phase 2 |
