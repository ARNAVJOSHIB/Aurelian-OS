# AURELIAN OS

<p align="center">
  <img src="docs/screenshots/aurelian-home.png" alt="AURELIAN OS — Home dashboard: Agency Score dial, Focus Instrument, agency state and constraints" width="100%">
</p>

<h3 align="center">A local-first Cognitive Operating System for the browser.</h3>

<p align="center">
  <a href="https://github.com/ARNAVJOSHIB/Aurelian-OS/actions/workflows/ci.yml"><img src="https://github.com/ARNAVJOSHIB/Aurelian-OS/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/tests-251%20passing-brightgreen" alt="Tests: 251 passing">
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-blueviolet" alt="Zero runtime dependencies">
  <img src="https://img.shields.io/badge/node-24%2B-339933?logo=node.js&logoColor=white" alt="Node 24+">
  <img src="https://img.shields.io/badge/license-proprietary-red" alt="License: Proprietary">
</p>

<p align="center">
  <b>AURELIAN OS</b> measures and grows one thing: <b>your agency</b>.<br>
  It is not a to-do app, not a chatbot, not a note-taking tool. It is an instrument panel for your own
  cognition — it watches how you decide, focus, learn and reflect, scores it, and recommends interventions.<br>
  Everything runs on your machine. No cloud. No accounts. Zero runtime dependencies.
</p>

---

## What you are looking at

The screenshots below are the **real running application** — captured live from `npm start`, with a demo
dataset (a Rust-learning mission, knowledge graph, and decisions) entered through the UI itself.

### The Agency Score — the North Star

| Cognition | Home |
|---|---|
| ![Cognition view: capacity radar, trajectory, advisory intervention](docs/screenshots/aurelian-cognition.png) | ![Home view: agency score dial and focus instrument](docs/screenshots/aurelian-home.png) |
| **Five-dimension Capacity Radar (RFC-007)** — Clarity, Execution, Attention, Energy, Alignment. The Advisory engine recommends interventions (e.g. *"Protect Uninterrupted Deep-Work Block"*) which you Accept or Reject — the machine proposes, **you** decide. | **The main dial** — Agency Score with confidence, the Focus Instrument for protected deep-work sessions, live agency state (dimensions active), and current constraints derived from your own observations. |

### Execution and Knowledge

| Execution | Knowledge |
|---|---|
| ![Execution view: missions, projects, tasks hierarchy](docs/screenshots/aurelian-execution.png) | ![Knowledge view: graph visualization and FTS5 search](docs/screenshots/aurelian-knowledge.png) |
| **Missions → Projects → Tasks** hierarchy. Completing a task automatically feeds an *execution observation* into the Agency Engine — the workflow bus is the point, not the task list. | **Knowledge graph** with SQLite FTS5 full-text search. Reflections can be promoted into knowledge items; the graph links concepts so lessons compound instead of scattering. |

### Decisions, Reflection, System

| Decisions | Reflect |
|---|---|
| ![Decisions view: decision register with alternatives](docs/screenshots/aurelian-decisions.png) | ![Reflect view: reflection log with promote-to-knowledge](docs/screenshots/aurelian-reflect.png) |
| **Decision register (ADR-003)** — every decision requires ≥2 alternatives, gets committed, and can later be *reviewed* with a quality score. Decision reviews feed the Agency Score's clarity dimension. | **Reflection log** — record expected vs. actual outcomes, extract lessons, and promote them straight into the Knowledge graph with one click. |

| System |
|---|
| ![System view: kernel status, event stream, registry health](docs/screenshots/aurelian-system.png) |
| **The kernel, exposed** — live status (`READY · HEALTHY`), command/query/event counters, the 7 services and 15 engines with per-component health, and the real-time event stream (SSE). Nothing about the machine is hidden from you. |

---

## The architecture in one minute

```
  Browser (PWA, Steampunk Vitoriano UI)
     │  HTTP + SSE
     ▼
  HttpServer  ──►  AurelianRuntime  ──►  15 Engines
                          │
                          ▼
                  ┌─────────────────┐
                  │ Cognitive Kernel │   Commands · Queries · Events
                  │  (domain-agnostic)│   ← the only 3 primitives
                  └─────────────────┘
                          │
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
   7 Services        SQLite (node:sqlite)  Chronicles
   auth · audit ·    FTS5 · migrations ·   cross-engine workflows
   plugins · sync ·  AES-256-GCM vault     (mission→agency, etc.)
   memory · AI · storage
```

Three rules the codebase actually enforces (there are tests that fail the build if you break them):

1. **Kernel purity** — `src/kernel/` contains zero domain imports. It orchestrates; it knows nothing about finance, health, or knowledge.
2. **Three primitives only** — Commands (state-changing), Queries (read-only), Events (immutable facts). No fourth mechanism exists.
3. **Zero runtime dependencies** — everything is Node.js builtins + TypeScript. `npm ci` installs 2 dev deps (`typescript`, `@types/node`) and nothing else.

### The 15 engines

| Cognition | Workflow | Domain | Infrastructure |
|---|---|---|---|
| Agency | Mission | Finance | Rules |
| Decision | Reflection | Health | Simulation |
| Attention | Knowledge | Relationship | |
| Context | Learning | Identity | |
| | Evolution | | |

### The 7 services

`Storage` (SQLite/in-memory) · `AI` (OpenAI-compatible HTTP, local-first) · `Memory` (episodic recall) · `Auth` (scrypt + HMAC tokens + RBAC) · `Audit` (append-only log) · `Plugins` (manifest + capability permissions + marketplace) · `Sync` (Hybrid Logical Clocks, outbox, conflict policy)

---

## Run it

```bash
git clone https://github.com/ARNAVJOSHIB/Aurelian-OS.git
cd Aurelian-OS
npm ci
npm start
```

Open **http://localhost:4100**. That's the whole setup — no database server, no API keys, no cloud account.

Optional environment:

```bash
PORT=4100                          # listen port
AURELIAN_DB=./data/aurelian.db    # SQLite file (default: ./.aurelian/aurelian.db)
AURELIAN_AI_ENDPOINT=http://localhost:11434/v1   # local Ollama / LM Studio / llama.cpp
AURELIAN_AI_MODEL=llama3.1:8b
AURELIAN_AUTH_MODE=token-required  # default: open-local
```

### Verify (what CI runs)

```bash
npm run verify   # typecheck + all 251 tests
npm run stress   # 1000 commands / 500 queries / 500 events live scenario
npm run build    # dist output
```

---

## Verification status (real numbers, last full run)

| Gate | Result |
|---|---|
| `npm run typecheck` | ✅ 0 errors |
| `npm test` | ✅ **251 / 251** (unit + integration + stress + performance budgets) |
| `npm run stress` | ✅ 1000 cmds, 500 queries, 50 crashes contained, 0 refused |
| `npm run build` | ✅ compiles clean |
| Architectural boundary test | ✅ kernel purity enforced in CI |

Stress scenario output (real):

```
commands  1000 processed, 100 failed (intentional 5% graceful + 5% crashes)
queries    500 processed, 0 failed
events    1511 published, 0 delivery failures
engines      3 registered, 50 crashes contained
heap used  13.98 MB
```

---

## Documentation

| Doc | Contents |
|---|---|
| [AGENTS.md](AGENTS.md) | The engineering charter — read this first |
| [PROGRESS.md](PROGRESS.md) | Phase-by-phase ledger, Phases 0–20, with honest deferrals |
| [Roadmap.md](Roadmap.md) | Vertical-slice progress + local AI hookup guide |
| [ARCHITECTURE_REVIEW.md](ARCHITECTURE_REVIEW.md) | Full architecture review (strengths, debt, risks) |
| [docs/PLATFORM_BIBLE.md](docs/PLATFORM_BIBLE.md) | Design language, philosophy, writing standards |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Getting started, concepts, workflows |
| [decisions/adrs/](decisions/adrs/) | ADR-001 … ADR-008 |

---

## Running on Android (remote access)

The whole OS is a local HTTP server + PWA, so there are three honest paths:

1. **Termux (today, zero code changes)** — `pkg install nodejs-lts git`, clone, `npm ci && npm start`, open `http://localhost:4100`, "Add to Home Screen" for a standalone PWA.
2. **Remote access to your PC** — expose `npm start` via Tailscale/WireGuard and open it from your phone; the PWA installs the same way. Auth tokens (`AURELIAN_AUTH_MODE=token-required`) are recommended.
3. **Native shell (future)** — a WebView wrapper running the Node runtime on-device. Deliberately deferred per ADR-004 until the cognitive model is proven; network sync transport is likewise deferred (the HLC ledger + outbox are built, the wire protocol is not).

---

## Project status

- **Beta 1.0** — all 20 phases implemented: kernel, 15 engines, AI layer, chronicles, plugins, security, sync core, CLI/SDK, PWA, ops, docs.
- **Deferred on purpose** (not missing, postponed by decision): native mobile/desktop binaries, cloud sync transport, marketplace hosting.
- One known limitation: the CI performance-budget test is wall-clock sensitive and can flake on loaded runners; it passes with margin locally (24 ms against a 100 ms budget).

---

## License

**Proprietary — All Rights Reserved.** © 2026 ARNAVJOSHIB.

This repository is public for **viewing and reference only**. You may not copy, use, modify, or
distribute the code without the owner's prior written permission. See [LICENSE](LICENSE).
