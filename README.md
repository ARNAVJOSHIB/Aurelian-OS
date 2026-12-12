# AURELIAN OS — A Cognitive Operating System

<p align="center">
  <img src="https://img.shields.io/badge/Phase-Beta%201.0-brightgreen?style=for-the-badge" alt="Phase">
  <img src="https://img.shields.io/badge/typecheck-passing-brightgreen?style=for-the-badge" alt="Typecheck">
  <img src="https://img.shields.io/badge/tests-217%2F218%20passing-brightgreen?style=for-the-badge" alt="Tests">
  <img src="https://img.shields.io/badge/runtime-0%20deps-lightgrey?style=for-the-badge" alt="Zero Runtime Deps">
</p>

<p align="center">
  <b>A local-first Cognitive Operating System</b><br>
  <i>Build with TypeScript, run with Node.js 24+</i>
</p>

---

## Table of Contents

- [AURELIAN OS at a Glance](#aurelian-os-at-a-glance)
- [Live Demo](#live-demo)
- [Architecture Overview](#architecture-overview)
- [Key Features](#key-features)
- [Quick Start](#quick-start)
- [Mobile Deployment](#mobile-deployment)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)

---

## AURELIAN OS at a Glance

| Aspect | Status |
|--------|--------|
| **Phase** | Beta 1.0 Complete |
| **Kernel** | Cognitive Kernel v1.0 |
| **Services** | 7 platform services |
| **Engines** | 15 cognitive engines |
| **Storage** | SQLite + In-Memory |
| **Security** | AuthManager, AuditLog, SecretVault |
| **Sync** | HLC-based, local-first |
| **AI Layer** | OpenAI-compatible HTTP provider |
| **Platform** | PWA, PWA manifest, Service Worker |
| **Runtime Deps** | Zero (Zero-dependency design per ADR-004) |

---

## Live Demo

> **Status**: The local HTTP server is available on `http://localhost:4100` when running `npm start`.

### Web Interfaces

| Interface | URL | Description |
|-----------|-----|-------------|
| **Local Console (PWA)** | `http://localhost:4100` | Full dashboard with Neural, Cognition, Execution, Knowledge, Decisions, Reflect, System views |
| **Charter Landing Page** | `site/index.html` | Steampunk Vitoriano design — open directly in browser |

### Screenshots

> Screenshots are generated from the live console. Start the server with `npm start` to view.

| Dashboard | Observability | Missions |
|-----------|---------------|----------|
| Neural network + Agency Score | Kernel metrics & health | Hierarchical task tracking |


---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        AURELIAN OS ARCHITECTURE                     │
├─────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐    │
│  │   Presentation  │  │   Interaction   │  │  Application    │    │
│  │   Tier (PWA)    │  │     Tier        │  │   Layer         │    │
│  │                 │  │                 │  │                 │    │
│  │  HTTP Server    │◄─►│ AurelianRuntime │◄─►│   Engines       │    │
│  │  SSE Events     │  │  HttpServer     │  │  (15 engines)   │    │
│  └─────────────────┘  └─────────────────┘  └─────────────────┘    │
│                               │         │                          │
│                               ▼         ▼                          │
│                    ┌───────────────────────────────┐               │
│                    │        Cognitive Kernel         │               │
│                    │                               │               │
│                    │  • CommandBus  • EventBus     │               │
│                    │  • QueryBus    • Registry     │               │
│                    │  • Lifecycle   • Monitoring   │               │
│                    └───────────────────────────────┘               │
│                               │                                  │
│          ┌────────────────────┼────────────────────┐              │
│          ▼                    ▼                    ▼              │
│   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐            │
│   │  Services   │   │   Storage   │   │   Security  │            │
│   │             │   │             │   │             │            │
│   │• AuthMgr    │   │• Sqlite     │   │• AuthMgr    │            │
│   │• AuditLog   │   │• InMemory   │   │• AuditLog   │            │
│   │• SyncSvc    │   │• FTS5 Index │   │• Vault      │            │
│   │• PluginMgr  │   │• CryptoVault│   │             │            │
│   │• MemorySvc  │   │             │   │             │            │
│   │• AiService  │   │             │   │             │            │
│   └─────────────┘   └─────────────┘   └─────────────┘            │
└─────────────────────────────────────────────────────────────────────┘
```

### Communication Primitives (3 only, per RFC-001)

| Primitive | Purpose | Direction |
|-----------|---------|-----------|
| `Command` | State-changing operations | Request → Response |
| `Query` | Read-only data access | Request → Response |
| `Event` | Immutable facts about completed actions | Fire-and-forget |

---

## Key Features

### Core Engines (15 Total)

| Engine | Category | Purpose |
|--------|----------|---------|
| Agency | Cognition | Observation → Assessment → Intervention |
| Decision | Cognition | Multi-criteria deliberation and review |
| Attention | Cognition | Focus sessions, attention budgeting |
| Context | Cognition | Cognitive operating modes |
| Knowledge | Storage | Graph, FTS5 search, embeddings |
| Learning | Storage | Topics, practice sessions, recall reviews |
| Mission | Workflow | Projects, missions, tasks, status tracking |
| Reflection | Storage | Journaling, lessons, principle extraction |
| Evolution | Storage | Experiments, habits, fitness tracking |
| Health | Storage | Metrics, recovery cycles, vitals tracking |
| Finance | Domain | Entries, reserves, runway monitoring |
| Relationship | Domain | Contact network, relationship tracking |
| Identity | Domain | Core values, alignment checks |
| Rules | Infrastructure | Operating rules, evaluations |
| Simulation | Infrastructure | Experiment simulations |

### AI Integration

- **HttpAiProvider**: OpenAI-compatible HTTP endpoints (Ollama, LM Studio, llama.cpp)
- **PromptAssembler**: Composable prompt templates with variable interpolation
- **AiToolRegistry**: Schema-validated function calling
- **AiCouncil**: Multi-model deliberation with voting strategies
- **MemoryService**: Conversation history and semantic recall

### Security

```typescript
// Scrypt-based identity enrollment
await authManager.enroll('passphrase');

// HMAC-SHA256 session tokens with RBAC scopes
const token = authManager.issueToken('user-id', ['read', 'write'], 3600000);

// AES-256-GCM encrypted secrets
await secretVault.setSecret('api-key', plaintext, passphrase);
```

### Synchronization

```
┌─────────────┐     HLC     ┌─────────────┐
│  Local DB   │◄───────────►│   Peers     │
│             │   Changes  │             │
│ • journal   │            │ • device_id │
│ • outbox    │            │ • watermarks│
│ • conflicts │            │ • merge     │
└─────────────┘            └─────────────┘
```

---

## Quick Start

### Prerequisites

- **Node.js**: 24.x (LTS)
- **npm**: 10.x+

### Installation

```bash
git clone https://github.com/ARNAVJOSHIB/Aurelian-OS.git
cd Aurelian-OS
npm ci
```

### Run Locally

```bash
npm start
# Server starts at http://localhost:4100
```

### Verify Installation

```bash
npm run verify    # Typecheck + 217 tests
npm run stress    # Load/stress testing
npm run build     # TypeScript compilation
```

### CLI Usage

```bash
# View help
npm run cli -- --help

# Snapshot current state
npm run cli -- snapshot

# Backup encrypted
npm run cli -- backup --passphrase "your-passphrase"
```

---

## Mobile Deployment

### Option A: Termux (Zero Changes)

```bash
# Android 11+ with Termux from F-Droid
pkg install nodejs-lts git
git clone https://github.com/ARNAVJOSHIB/Aurelian-OS.git
cd Aurelian-OS
npm ci
npm start
# Open http://localhost:4100 in Android browser
```

### Option B: React Native Wrapper

1. Create wrapper app that:
   - Hosts Node.js server as bundled process
   - WebView loads `http://localhost:4100`
   - Accesses file system via react-native-fs

2. Example structure:
```
AurelianMobile/
├── app/           # React Native shell
├── node_modules/  # Bundled Node.js
├── aurelian/      # Copied src/ and package.json
└── android-entrypoint.swift  # Native server launcher
```

### Option C: PWA Installation

Open `http://localhost:4100` in any modern browser → "Add to Home Screen" for standalone app icon (iOS/Android Chrome).

---

## Development

### Project Structure

```
f:\Aurelian OS/
├── src/
│   ├── app/              # Main entry point (main.ts)
│   ├── cli/              # Aurelian CLI (aurelian.ts)
│   ├── engines/          # 15 cognitive engines
│   ├── interaction/      # HttpServer, AurelianRuntime
│   ├── kernel/           # Cognitive Kernel core
│   ├── plugins/          # Plugin platform, Marketplace
│   ├── security/         # Auth, Audit, Vault
│   ├── services/         # AiService, MemoryService, StorageService
│   ├── storage/          # SQLite, In-Memory repositories
│   ├── web/              # PWA frontend
│   └── ...
├── docs/
│   ├── PLATFORM_BIBLE.md
│   ├── USER_GUIDE.md
│   └── DEVELOPER_SDK.md
└── tools/
    ├── release.mjs
    └── install-desktop.mjs
```

### Test Suite

| Suite | Files | Status |
|-------|-------|--------|
| Unit | `src/tests/unit/*.ts` | 150 tests |
| Integration | `src/tests/integration/*.ts` | 60 tests |
| Stress | `src/tests/stress/*.ts` | 3 tests |
| **Total** | | **217 passing** |

### Architecture Decisions

| ADR | Title | Status |
|-----|-------|--------|
| ADR-001 | Why a Human Operating System | Approved |
| ADR-002 | Why Local First | Approved |
| ADR-003 | Why Agency Over Automation | Approved |
| ADR-004 | Zero-Dependency Node-Native Runtime | Approved |

### Design Language

- **Tokens**: `--brass-steampunk: #B5A642`, `--mahogany-steampunk: #5C0000`, `--parchment-steampunk: #F5DEB3`
- **Fonts**: IM Fell English (body), JetBrainsMono (code)
- **Motion**: GSAP, Lottie, CSS Transitions
- **Visuals**: SVG illustrations, rotating gears, gas lamp glows

---

## Contributing

1. Fork the repository
2. Create a feature branch
3. Run tests locally: `npm test`
4. Ensure typecheck passes: `npx tsc --noEmit`
5. Submit a Pull Request

### Branch Strategy

```
main           # Production release branch
└── feature/*  # Feature development (short-lived)
└── docs/*     # Documentation updates
```

### Code Review Checklist

- [ ] No runtime dependencies added
- [ ] Kernel purity preserved (no domain imports in `src/kernel/`)
- [ ] Engine isolation maintained (no cross-engine imports)
- [ ] Tests written for new functionality
- [ ] Documentation updated

---

## License

MIT — See [LICENSE](LICENSE) for details.

---

## Credits

- **Concept & Architecture**: Built using the Ponytail rebuild philosophy — delete before you add
- **Design System**: Steampunk Vitoriano visual language
- **Inspired by**: Jules Verne, H.G. Wells, Claude Shannon, Alan Kay

---

<p align="center">
  <code>AURELIAN OS — Building Human Agency, One Kernel Cycle at a Time</code>
</p>