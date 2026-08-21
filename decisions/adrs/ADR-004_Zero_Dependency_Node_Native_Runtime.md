# ADR-004: Why a Zero-Dependency Node-Native Runtime?

**Status:** Approved
**Date:** 2026-08-21
**Decision ID:** ADR-004

---

## 1. Context

The Alpha 0.0.1 milestone declared the Kernel complete and validated. In practice the repository could neither compile nor execute its own test suite. Two independent causes were discovered:

1. **`ts-node` is structurally incompatible with the installed compiler.** The project depends on TypeScript `7.0.2`, which is the native (Go) compiler distribution. It no longer exposes the JavaScript compiler API (`ts.sys`, `ts.createProgram`) that `ts-node@10` requires to register a runtime transform. Every `npm test` and `npm run stress` invocation terminated with `TypeError: Cannot read properties of undefined (reading 'fileExists')`.
2. **Type resolution was silently misconfigured.** `tsconfig.json` specified `module: CommonJS` with no `moduleResolution` and no `types`. Under TypeScript 7 this failed to resolve `@types/node`, so `crypto`, `process`, `node:test`, and `node:assert` were all unresolved identifiers.

The declared milestone therefore rested on a test suite that had never run. This is a direct violation of the Engineering Charter's requirement to prefer executable validation over theoretical documentation.

Separately, the investigation established that the target runtime (Node 24.12) has absorbed three capabilities the platform was about to take on dependencies for: native TypeScript execution (`amaro`), a native test runner (`node:test`), and an embedded SQL database (`node:sqlite`).

---

## 2. Problem Statement

The platform needs a build and execution model that (a) actually runs, (b) does not depend on a third-party transform layer that can decouple from the compiler again, and (c) does not accumulate native-compilation dependencies for the Local Knowledge Store.

A Cognitive Operating System intended to remain maintainable for decades cannot rest its execution model on a transitive toolchain whose compatibility with the compiler is incidental.

---

## 3. Decision

AURELIAN OS shall adopt a **Zero-Dependency Node-Native Runtime**.

* **Execution:** Node executes `.ts` sources directly via native type-stripping. No runtime transform layer.
* **Module system:** ESM (`"type": "module"`). Relative imports carry explicit `.ts` extensions.
* **Type checking:** `tsc --noEmit` is a verification gate only, never an execution prerequisite.
* **Distribution build:** `tsc` with `rewriteRelativeImportExtensions` rewrites `.ts` specifiers to `.js`, emitting standards-compliant ESM.
* **Testing:** `node:test` and `node:assert`. No test framework dependency.
* **Persistence:** `node:sqlite` for the Local Knowledge Store. No native-compilation dependency.
* **Syntax constraint:** `erasableSyntaxOnly: true`. The platform uses only TypeScript syntax that erases to valid JavaScript.
* **Runtime dependencies:** zero, permanently. `devDependencies` are limited to the compiler and its type definitions.

---

## 4. Rationale

Explicitly linking to MSS Constitutional Principles:

* **Principle 6, Local First.** `node:sqlite` gives the Local Knowledge Store a zero-install, zero-native-build persistence engine. Nothing about local storage depends on a package registry remaining reachable or a native toolchain remaining functional.
* **Principle 9, Evolution without instability.** The failure being corrected was caused precisely by a dependency drifting out of compatibility with the compiler. Removing the transform layer removes that entire class of failure.
* **Principle 1, Truth over comfort.** The milestone was reported complete while its verification was inoperative. The runtime model must make verification cheap and unavoidable, not optional.
* **Engineering Charter, "avoid unnecessary dependencies" and "no unnecessary frameworks."** The runtime now provides natively what the platform would otherwise import.

The `erasableSyntaxOnly` constraint deserves specific justification. Node's type-stripper cannot process TypeScript constructs that require code generation: parameter properties, `enum`, and `namespace`. Rather than enable `--experimental-transform-types` to work around this, the platform forbids the constructs. This makes the compiler enforce, permanently and mechanically, that sources remain directly executable. The constraint costs very little: parameter properties become explicit field assignments, and `enum` becomes a `const` object with a derived union type — which is better practice regardless.

---

## 5. Alternatives Considered

* **Alternative A: Downgrade TypeScript to 5.x to restore `ts-node`.** Rejected. Retains a transform dependency that can decouple again, and abandons the substantially faster native compiler.
* **Alternative B: Replace `ts-node` with `tsx` or `swc`.** Rejected. Solves the immediate breakage but keeps a permanent third-party transform layer for a capability the runtime now provides natively.
* **Alternative C: Compile-then-run (`tsc` before every execution).** Rejected. Makes the build a prerequisite of every test run, slows iteration, and introduces stale-artifact failure modes.
* **Alternative D: Keep CommonJS, convert imports to `require`.** Rejected. Commits the platform to a legacy module system for its entire lifetime to avoid a one-time migration.
* **Alternative E: Node-native execution with `erasableSyntaxOnly`.** **Accepted.** No transform layer, no experimental flags, and the constraint is mechanically enforced by the compiler.
* **Alternative F: `better-sqlite3` or Drizzle for persistence.** Deferred, not rejected. `node:sqlite` is currently marked experimental. See Risks.

---

## 6. Tradeoffs

**Advantages:** the toolchain works; zero runtime dependencies; no native compilation step; substantially faster compiler; no transform layer to drift; dev and build paths both verified; supply-chain surface reduced to two devDependencies.

**Costs:** `erasableSyntaxOnly` forbids parameter properties, `enum`, and `namespace`; a hard floor of Node >= 24; `.ts` import extensions are unusual to read; `node:sqlite` is experimental and emits a warning suppressed via `--disable-warning`.

These costs are accepted because they are static and visible, whereas dependency drift is dynamic and was already demonstrated to fail silently.

---

## 7. Risks

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| `node:sqlite` API changes while experimental | Medium | All access is confined behind the repository interfaces defined in the Data Layer. No engine imports `node:sqlite` directly. |
| Node native type-stripping semantics change | Medium | `erasableSyntaxOnly` keeps sources within the narrowest, most stable subset. `tsc` emit remains a fully supported fallback path. |
| Node >= 24 floor blocks a deployment target | Low | Declared in `engines`. The `tsc` build emits standard ESM runnable on older runtimes if ever required. |
| Contributors reintroduce non-erasable syntax | Low | `npm run typecheck` fails the build. Enforced mechanically, not by review. |

---

## 8. Consequences

**Easier:** running tests; adding a persistence layer; onboarding (`npm install` fetches two packages); auditing the dependency tree; trusting that a green milestone is actually green.

**More difficult:** using TypeScript `enum` or parameter properties, both now compile errors; adopting libraries that assume CommonJS.

---

## 9. Affected Documents

* `SDD-001_Kernel_Design.md` — Section 4 describes a `contracts/` and `bus/` layout that the implementation does not use (`interfaces/`, `command-bus/`, `query-bus/`, `event-bus/`). Requires reconciliation.
* `RM-001_Kernel_Runtime_Model.md` — Section 2 omits the `Paused` and `SafeMode` states present in the implemented `KernelState` union.
* `package.json`, `tsconfig.json` — implement this decision.
* `AGENTS.md` — Current Stage section should reflect that Alpha 0.0.1 verification was inoperative and is now repaired.

---

## 10. Compliance

* `npm run verify` (`typecheck` then `test`) is the single required gate. It must pass before any commit.
* `erasableSyntaxOnly` and `verbatimModuleSyntax` enforce the syntax subset at compile time.
* Any proposal to add a runtime dependency requires a superseding ADR.
* Any direct import of `node:sqlite` outside the Data Layer repository implementations is an architectural violation.

---

## 11. Future Revisions

Re-evaluate when: `node:sqlite` stabilises or is deprecated; Node's type-stripping gains support for the currently forbidden constructs; a genuine requirement to ship to a runtime older than Node 24 appears; or the platform needs a dependency that cannot be satisfied natively.
