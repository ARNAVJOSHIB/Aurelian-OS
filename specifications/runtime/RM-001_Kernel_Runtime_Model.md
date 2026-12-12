# RM-001: Kernel Runtime Model

**Status:** Approved
**Version:** 1.2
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

### 1.2 Revision note (v1.1 → v1.2)
v1.1 specified the runtime that Phase 2 then built. This revision records the result: every
deviation listed in v1.1 §8 is closed, and three facts discovered during implementation are
now specified rather than left implicit.

1. **Deferred pause.** `PauseKernel` issued while dispatch is in flight is honoured, not
   refused. See §4.1.
2. **`EventPublished` is not emitted.** See §5.3 for why, and what replaces it.
3. **Isolated-failure diagnostics.** Failure isolation (RFC-001 §11) creates an obligation
   to make swallowed failures knowable. See §6.1.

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

### 3.2 Concurrency and the `Running` state
`Running` means *at least one* dispatch is in flight, not exactly one. The runtime enters
`Running` on the first concurrent dispatch and returns to `Ready` when the last one settles.
Consequently a burst of N concurrent commands produces one `Running → Ready` pair, not N.

Treating `Running` as a per-dispatch toggle would emit N redundant transition pairs and could
leave the runtime in `Running` after all work had finished.

---

## 4. Commands (Inputs)
The Kernel runtime accepts the following explicit commands:
* `InitializeKernel`: Triggers the boot sequence.
* `RegisterEngine`: Connects an engine to the Kernel registry. Legal only in `Shutdown` or `Registering`.
* `DispatchIntent`: Routes a user intent to the appropriate engine. Legal only in `Ready` or `Running`.
* `PauseKernel` / `ResumeKernel`: Suspends and restores dispatch without discarding registrations.
* `ShutdownKernel`: Initiates graceful termination.

### 4.1 `PauseKernel` under load
`Running → Paused` is not a permitted transition (§3.1), but `PauseKernel` shall not be
refused merely because dispatch happens to be in flight: a caller cannot know whether it is,
so refusal would make the command fail unpredictably under exactly the conditions that make
pausing worth asking for.

`PauseKernel` issued in `Running` therefore:
1. refuses all further dispatch from the moment of the call, so the in-flight set can drain;
2. completes only once the last in-flight dispatch settles, transitioning `Running → Ready → Paused`;
3. does not cancel in-flight work — a dispatch already accepted shall complete.

The command completes when the runtime is actually `Paused`, never before. `ShutdownKernel`
during a pending pause releases the waiting caller rather than leaving it blocked forever.

### 4.2 `ShutdownKernel` ordering
Engines shall be stopped and disposed **before** the transition to `Shutdown`. Transitioning
first would make the runtime report itself terminated while engines were still live and still
accepting dispatch. Every engine shall be given the chance to stop even if an earlier one
throws, so one badly behaved engine cannot leak the resources of all the others.

---

## 5. Events (Outputs)

### 5.1 Normative lifecycle events
The Kernel publishes these asynchronous events upon completed state changes:
* `KernelBooted`: Emitted when the Kernel enters the `Ready` state.
* `EngineRegistered`: Emitted when an engine successfully connects.
* `IntentDispatched`: Emitted when a command is successfully routed. Carries the caller's `correlationId` so causality is traceable end to end (RFC-001 §12).
* ~~`EventPublished`~~: Withdrawn in v1.2. See §5.3.
* `KernelShutdown`: Emitted when the runtime is terminating.
* `KernelEnteredSafeMode`: Emitted when validation fails and the runtime degrades.

### 5.2 Observability signal
* `KernelStateChanged`: Emitted on **every** state transition, carrying the previous and next state. This is a general observability signal, not a substitute for the events in §5.1. Subscribers requiring specific lifecycle semantics shall subscribe to §5.1 events.

### 5.3 `EventPublished` shall not be emitted
v1.0 and v1.1 both listed `EventPublished` among the lifecycle events. It is withdrawn.

Publishing an event to announce that an event was published is self-referential: the
announcement is itself a publication, so either it recurses without bound or it is
special-cased, and a special case in the one mechanism every component depends on is worse
than the missing signal. The need it was meant to serve — knowing what the runtime broadcast —
is met by the `eventsPublished` and `failedEvents` counters in §6 and by subscribing to the
event types themselves.

Any future need for publication-level tracing shall be met by an interception hook specified
in an ADR, not by an event about events.

> **Implementation status (Phase 2).** All §5.1 events are emitted. `KernelStateChanged`
> (§5.2) is emitted on every transition. `EventPublished` is withdrawn per §5.3.
> `IntentDispatched` is emitted only when an engine actually handled the command: an
> unroutable command produces a failure result and no event, because no intent was dispatched.

---

## 6. Internal State
During runtime, the Kernel manages the following transient orchestration state:
* **Engine Registry:** A list of active, connected cognitive engines.
* **Service Registry:** A list of active, connected platform services.
* **Command Queue:** Pending state mutations awaiting dispatch.
* **Event Bus:** Asynchronous notifications in flight.
* **Lifecycle State:** The current operational mode (e.g., Booting, Ready).
* **Runtime Metrics:** Counters and latency measurements for commands, queries, events, and failures. Command and query latency are accounted separately; neither is folded into the other.
* **Component Health:** Per-engine consecutive and cumulative failure counts, aggregated worst-wins. Tracking is **passive**: the runtime records outcomes it already observes and shall not probe engines on a timer, which would both violate RFC-001 §12 and consume attention the Attention Scheduler governs.
* **Isolated Failure Log:** See §6.1.

*(Note: The Kernel explicitly does not own the Cognitive Blackboard, Context, or Intent. These are managed by dedicated cognitive subsystems like the Context Engine.)*

### 6.1 Isolated failures
RFC-001 §11 requires the runtime to isolate failures rather than propagate them. That creates
an obligation: a failure that is swallowed must still be knowable, or the platform is lying by
omission (MSS Principle 1, truth over comfort).

The runtime shall retain a **bounded** record of every failure it isolates — event-subscriber
throws, lifecycle-listener throws, engine boot and shutdown failures — tagged with its source,
message and time. The record is bounded because an unbounded one is a memory leak triggered
precisely when the platform is already unwell. Total count is exposed as the
`isolatedFailures` metric; a reporter may be installed to stream entries out.

Two things it shall not be:
* **Not a console write.** The runtime shall not assume a console exists. It does not on
  desktop, on mobile, or in a test runner, where thousands of isolated failures become tens of
  thousands of lines of noise and the signal is lost.
* **Not an event.** A subscriber to a delivery-failure event could itself throw, and
  publishing the resulting failure would recurse.

Non-zero `isolatedFailures` with everything else green means something is broken quietly and
shall be treated as a defect, not as background noise.

### 6.2 Health is not liveness
Aggregate health and lifecycle state are independent. A runtime in `Ready` with an `Unhealthy`
engine is correctly reporting both facts: it is running, and a capability it hosts is broken.
`SafeMode` is reported `Unhealthy` regardless of individual engine status, because the platform
is not delivering its contracted capability. An untracked component is `Unknown`, never
`Healthy` — absence of evidence is not evidence of health.

---

## 7. Runtime Dependencies
For Alpha 0.1, the Kernel has no external runtime dependencies. It acts as the foundational orchestrator. Per ADR-004 this is a permanent constraint, not a temporary simplification: the Kernel shall never acquire a runtime dependency.

---

## 8. Known Deviations From Implementation

Recorded so that specification and code do not drift silently. Each is tracked in `PROGRESS.md`.

### 8.1 Closed in Phase 2

| Deviation | Specified | Was | Resolved by |
| :--- | :--- | :--- | :--- |
| Validation phase | `Validating` state required | absent; boot went `Registering → Ready` | `AurelianKernel.#validate()`; structural check of the full Engine contract |
| Lifecycle events | discrete events (§5.1) | only `KernelStateChanged` | all emitted; `EventPublished` withdrawn per §5.3 |
| Transition legality | illegal transitions rejected (§3.1) | no guard | `LifecycleStateMachine`, driven by `LEGAL_TRANSITIONS` as data |
| Shutdown ordering | engines stopped before `Shutdown` (§4.2) | state set first | reordered; engine throws no longer abort the sweep |
| Pause / Resume | `PauseKernel`, `ResumeKernel` | absent | implemented, including the deferred pause of §4.1 |
| Safe Mode entry | on validation or engine failure | absent; boot threw | `#enterSafeMode()`; the error is still rethrown so the caller knows boot failed |
| Query latency | part of Runtime Metrics (§6) | measured then discarded | separate `command` and `query` latency accumulators |

### 8.2 Open

| Deviation | Specified | Implemented | Resolution |
| :--- | :--- | :--- | :--- |
| Safe Mode command subset | "a documented minimal subset of commands is accepted" (§2) | all dispatch refused in `SafeMode` | Needs the subset to be *defined* first. Refusing everything is the honest interpretation of an undefined subset; accepting an arbitrary set would be worse. Tracked for Phase 11 (Security) alongside permission scoping. |
| Service Registry | listed in §6 | absent; `registeredServices` reports 0 | RFC-003, Phase 3 |
| Command Queue | listed in §6 | absent; dispatch is direct and concurrent | Requires the Attention Scheduler to define queueing policy. Phase 2 deliberately did not invent one: a queue without a scheduling policy is just latency. |
| `RegisterEngine` as a command | §4 models registration as a runtime command | registration is a direct registry call, legal only before `boot()` | Deferring to RFC-003, which defines whether the registry is itself addressable via the command bus. |
