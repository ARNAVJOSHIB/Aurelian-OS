# AURELIAN OS — Developer SDK Guide

Guide for building Cognitive Engines, Chronicles, Plugins, and Host Adapters on the zero-dependency Node 24 platform (`ADR-004`, `ADR-005`, `ADR-008`, `RFC-010`).

---

## 1. Runtime & TypeScript Rules (`ADR-004`)

* **Node Version:** `>= 24.0.0` (native `.ts` execution via type-stripping).
* **Zero Runtime Dependencies:** Never add entries to `package.json` `dependencies`. Use Node built-ins (`node:crypto`, `node:sqlite`, `node:http`, `node:fs`, `node:test`).
* **Strict Erasable Syntax (`tsconfig.json`):**
  * `erasableSyntaxOnly: true` — **forbidden:** TypeScript `enum`, `namespace`, and constructor parameter properties (`constructor(private x: string)`). Use `as const` objects + derived union types and explicit class fields.
  * `verbatimModuleSyntax: true` — use `import type` for type-only imports.
  * `noUncheckedIndexedAccess: true` — guard indexed array/map reads.
  * Relative imports in `src/**/*.ts` must carry explicit `.ts` extensions (`rewriteRelativeImportExtensions: true` rewrites them to `.js` during `npm run build`).

---

## 2. Writing a Cognitive Engine (`ADR-005`, `SDD-005`)

Engines live under `src/engines/<domain>/` and implement `Engine` (typically extending `BaseEngine` in `src/engines/BaseEngine.ts`, outside `src/kernel/`).

### Structural Rules

1. **Zero Kernel Leakage:** Never import from `src/engines/` inside `src/kernel/`.
2. **Zero Sibling Coupling (`ARCH-000 §8`):** Never import another engine (`src/engines/<other>/`). Coordinate across engines via Kernel `Command`, `Query`, and `Event` primitives inside `src/chronicles/`.
3. **Storage via `IRepository<T>`:** Accept repository ports via constructor injection (`StorageService.createRepository(...)` backed by `InMemoryRepository` or SQLite `domain_records` Migration v2). Never import `node:sqlite` inside an engine.
4. **Correlation Preservation (`ARCH-002`):** Pass `command.metadata.correlationId` onto every emitted `Event.correlationId`.

### Minimal Engine Skeleton

```ts
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult, Query, QueryResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export interface ExampleRecord {
    id: string;
    label: string;
    version: number;
    createdAt: number;
    updatedAt: number;
}

export class ExampleEngine extends BaseEngine {
    readonly #repo: IRepository<ExampleRecord>;

    constructor(repo: IRepository<ExampleRecord>) {
        super('engine:example', 'Example Engine', '1.0.0');
        this.#repo = repo;
    }

    override canHandle(command: Command): boolean {
        return command.type === 'CreateExample';
    }

    override canHandleQuery(query: Query): boolean {
        return query.type === 'ListExamples';
    }

    override async execute(command: Command): Promise<CommandResult> {
        // Validate payload -> persist via this.#repo -> return { success: true, events, output }
        return super.execute(command);
    }

    override async executeQuery(query: Query): Promise<QueryResult> {
        if (query.type === 'ListExamples') {
            return { success: true, output: this.#repo.getAll() };
        }
        return super.executeQuery(query);
    }
}
```

*(Note: After the Track A `SDD-005 §1` `BaseEngine` rebuild, declarative `registerCommand` / `registerQuery` handler maps eliminate manual `canHandle` / `execute` switches.)*

---

## 3. Writing a Chronicle Workflow (`RFC-010 §4`, `ARCH-000 §6.6`)

Chronicles live in `src/chronicles/` and orchestrate multi-engine workflows without creating direct engine dependencies:

1. Subscribe to domain events on `kernel.eventBus`.
2. Check Kernel state (`Ready` / `Running`) before dispatching follow-up work.
3. Dispatch `Command` or execute `Query` through `kernel.commandBus` / `kernel.queryBus`, preserving `event.correlationId` as `correlationId`.
4. Isolate async reaction failures via `kernel.failures.record('chronicle:<name>', err)` so subscriber errors never crash the event bus.

---

## 4. Writing a Plugin (`RFC-010 §5`, `src/plugins/`)

Plugins package third-party or modular engines with explicit SHA-256 verification and least-privilege capability declarations:

```ts
export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string;
    entry: string;
    sha256: string;
    permissions: Array<
        'query:read' | 'command:dispatch' | 'event:subscribe' | 'storage:collection' | 'ai:complete'
    >;
    commands: string[];
    queries: string[];
}
```

* Declare your plugin with `definePlugin(manifest, factory)`.
* Compute `sha256` over the entry module bytes; `PluginManager` verifies the digest before loading and wraps Kernel buses to reject undeclared `commands` / `queries` or ungranted `permissions`.
* Runtime installation and removal use Kernel `RegisterEngine` and `UnregisterEngine` commands (`RFC-010 §1`).

---

## 5. Testing & Verification

Tests use Node's native `node:test` and `node:assert/strict` (`src/tests/{unit,integration,stress}/`):

* Use `MockEngine` (`src/testing/MockEngine.ts`) to test Kernel routing, failure isolation, and lifecycle without domain state.
* Assert exact counters (`commandsProcessed`, `eventsPublished`, `isolatedFailures`), edge cases, and boundary guards (`src/tests/integration/agency-runtime.test.ts` checks `src/kernel/` isolation and zero `https://` URLs in `src/web/`).

### Verification Commands

```bash
npm run typecheck                  # tsc --noEmit (strict + erasableSyntaxOnly)
npm test                           # all unit, integration, and stress tests
npm run verify                     # typecheck + test (mandatory gate before commit)
npm run stress                     # sustained throughput & Agency determinism scenario
npm run build                      # emit standard ESM to dist/
node tools/install-desktop.mjs --dry-run
node tools/release.mjs --dry-run   # verifies checksummed release manifest over dist/ & src/web/
```
