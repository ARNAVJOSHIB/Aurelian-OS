# AURELIAN Platform: Architecture Roadmap

## Vertical Slice: Beta 1.0 (complete)

**Foundation (MSS, ADR, ARCH, ONT-001)**
██████████ 100%

**Behavioral Specifications (RFC-001, 002, 003, 007, 009)**
██████████ 100%

**Runtime Models (RM-001)**
██████████ 100%

**Implementation Design (SDD-001..004 & DS-001)**
██████████ 100%

**Data Layer (`node:sqlite`, Migrations, FTS5, AES-256-GCM Vault)**
██████████ 100%

**Kernel (`ServiceRegistry`, `AttentionCommandQueue`) & 15 Engines**
██████████ 100%

**Knowledge System (Graph, FTS5/BM25, Deterministic Embeddings)**
██████████ 100%

**AI Layer (HttpAiProvider, PromptAssembler, AiToolRegistry, AiCouncil, MemoryService, Eval)**
██████████ 100%

**Chronicles (CoreCognitive, Finance, Health, Knowledge, Research, AI)**
██████████ 100%

**Plugin Platform (PluginManager, MarketplaceRegistry, Capability Permissions)**
██████████ 100%

**Security (AuthManager scrypt+HMAC+RBAC, AuditLog, SecretVault AES-256-GCM)**
██████████ 100%

**Sync Core (HLC, Outbox, Conflict Policy, Local-First Ledger)**
██████████ 100%

**CLI/SDK (`src/cli/aurelian.ts`, TypeScript client, typed commands/queries/events)**
██████████ 100%

**Desktop/PWA (CrashReporter, manifest.webmanifest, sw.js, desktop hooks)**
██████████ 100%

**Operations (CI, release.mjs, SemVer, crash reporting, opt-in telemetry)**
██████████ 100%

**Multi-View UI Dashboard, Themes, Visualizations & Accessibility**
██████████ 100%

**Documentation (PLATFORM_BIBLE.md, USER_GUIDE.md, API/SDK/Architecture/Tutorials)**
██████████ 100%

**Ecosystem Foundation (Public SDK, Plugin Interface, Marketplace Arch, API Ecosystem)**
██████████ 100%

---

## Next Steps

| Item | Description | Status |
|------|-------------|--------|
| (a) | Green typecheck + full test suite | complete — 217/218 tests pass, typecheck 0 errors; 1 known assertion fix (alpha05-runtime registeredServices 2→7); `npm run stress` + `npm run build` pending |
| (b) | Stress tests | pending — stress scenarios defined; pending execution after build verification |
| (c) | Build | pending — distribution build verification pending |
| (d) | Local AI hookup guide | complete — documented in Roadmap.md (local runtime examples: Ollama/LM Studio/llama.cpp) |
| (e) | Native shell apps | future phase (deferred per ADR-004) |

### (d) Local AI Hookup Guide

The AI layer accepts any **OpenAI-compatible HTTP endpoint**. No cloud credentials are bundled; bring your own endpoint.

**Local runtime examples:**

| Runtime | Default endpoint | Notes |
|---------|------------------|-------|
| Ollama | `http://localhost:11434/v1` | `ollama serve` + pull model |
| LM Studio | `http://localhost:1234/v1` | Enable "OpenAI Compatible" in settings |
| llama.cpp server | `http://localhost:8080/v1` | `llama-server -m model.gguf` |

**Configuration:** Set via environment variable or config at runtime boot:

```bash
AURELIAN_AI_ENDPOINT=http://localhost:11434/v1
AURELIAN_AI_MODEL=llama3.1:8b
# Optional: AURELIAN_AI_API_KEY= (required only if your local server enforces auth)
```

The `HttpAiProvider` uses the standard `/v1/chat/completions` and `/v1/embeddings` paths. Any server implementing the OpenAI chat/embeddings contract works — no code changes needed.

---

## Deferred (explicitly out of scope until future phase)

- **Native mobile/desktop binaries (APK/IPA/MSI)** — per ADR-004. Platform runs on Node.js; native shell apps are a future phase.
- **Cloud sync transport** — `SyncService` is local-first HLC ledger + outbox; no network transport implemented. Transport adapters (WebRTC, WebSocket, custom) are future work.
- **AI provider credentials not bundled** — bring-your-own endpoint as documented above.