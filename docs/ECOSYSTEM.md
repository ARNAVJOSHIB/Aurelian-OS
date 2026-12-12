# AURELIAN OS — Ecosystem & Extensibility Policy

Defines the public SDK boundary, third-party plugin governance, local marketplace architecture, and compatibility rules for Phase 20 (`RFC-010 §5`, `RFC-010 §8`, `MSS §20`, `§26`).

---

## 1. Public SDK Surface

External extensions and host tools integrate strictly through documented, stable entrypoints (`ARCH-000 §8`, `RFC-010 §8`):

* **Core SDK Barrel (`src/sdk/index.ts`, `RFC-010 §8`):** Re-exports Kernel interfaces (`Command`, `Query`, `Event`, `Engine`, `PlatformService`), `BaseEngine`, repository ports (`IRepository`), plugin helpers (`definePlugin`), AI provider contracts (`AiProvider`), and runtime constructors (`AurelianRuntime`).
* **Host Platform Adapters (`src/platform/`):**
  * `CrashReporter` (`src/platform/CrashReporter.ts`) — attachable failure telemetry sink with automatic redaction.
  * `desktop.ts` (`src/platform/desktop.ts`) — host capability detection, launcher generation, `.aurelian` file associations, and release manifest signing/verification.

Extensions must **never** import internal SQLite tables (`src/storage/sqlite/*`) or reach across sibling engine internals (`src/engines/<other>/*`).

---

## 2. Third-Party Plugin Manifest & Capability Model (`RFC-010 §5`)

Every third-party extension is packaged with a declarative `PluginManifest` and verified before registration:

```json
{
  "id": "plugin:example-tracker",
  "name": "Example Tracker",
  "version": "1.0.0",
  "description": "Adds domain-specific telemetry via Kernel primitives",
  "entry": "./index.js",
  "sha256": "<hex-sha256-of-entry>",
  "permissions": ["query:read", "event:subscribe", "storage:collection"],
  "commands": ["RecordExampleMetric"],
  "queries": ["ExampleSummaryQuery"]
}
```

### Capability Scopes

| Capability | Permitted Kernel / Platform Action |
| :--- | :--- |
| `query:read` | Execute declared read-only queries on `kernel.queryBus` |
| `command:dispatch` | Dispatch declared mutating commands on `kernel.commandBus` |
| `event:subscribe` | Subscribe to immutable domain/kernel events on `kernel.eventBus` |
| `storage:collection` | Read/write an isolated `domain_records` collection via `IRepository<T>` |
| `ai:complete` | Request advisory synthesis through `AiService` (always subject to secret scrubbing) |

### Containment Guarantees

1. **SHA-256 Pinning:** `PluginManager` verifies the entry module's SHA-256 digest before dynamic import.
2. **Kernel Proxy Wrapping:** Plugins receive a capability-scoped Kernel adapter; undeclared commands, undeclared queries, or ungranted capabilities fail deterministically.
3. **Failure Isolation (`INV-006`):** Plugin crashes increment `HealthMonitor` counters and isolate into `FailureLog` without taking down core engines.
4. **Zero-Dependency Preservation (`ADR-004`):** Core distribution ships with 0 runtime dependencies; self-contained single-file ESM plugins must declare no mandatory external runtime registry calls.

---

## 3. Local Marketplace & Extension Registry (`ADR-002`)

Consistent with Local First governance:
* The marketplace index is a **local-first verifiable catalog** (JSON manifest entries pinned by `sha256`) inspected via `ListPluginsQuery` and managed via `InstallPlugin` / `UnloadPlugin` (or `aurelian plugin ...`).
* No cloud account or remote store heartbeat is required to discover, verify, enable, or unload installed plugins.
* Release artifacts distributed across machines carry an HMAC-SHA256 `aurelian-release-manifest-v1` verified by `verifySignedReleaseManifest()` prior to installation (`src/platform/desktop.ts`).

---

## 4. Versioning, Deprecation & Compatibility Policy (`MSS §20`, `§26`)

| SemVer Segment | Meaning in AURELIAN OS | Governance Gate |
| :--- | :--- | :--- |
| **Major (`X.0.0`)** | Breaking Kernel primitive, ontology, or storage schema change | Approved ADR + Architecture Review (`REV-XXX`) |
| **Minor (`0.X.0`)** | New Engine, Chronicle, Query/Command, or backward-compatible capability | Approved RFC + `npm run verify` |
| **Patch (`0.0.X`)** | Bug fix, performance tightening, or security patch preserving contracts | Regression test + `npm run verify` |

* **Storage Evolution:** SQLite `domain_records` records carry per-record `schema_version` and `version` (`INV-005`), enabling non-destructive forward migrations across versions.
* **Entity Lifecycle (`MSS §20`):** Extensions and knowledge schemas follow `Draft → Review → Approved → Active → Deprecated → Archived`. Deprecated commands/queries emit warnings for at least one minor release before archival.
