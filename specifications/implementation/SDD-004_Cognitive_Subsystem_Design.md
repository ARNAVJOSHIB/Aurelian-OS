# SDD-004: Cognitive Subsystems, Knowledge Graph, and Multi-View UI Design

**Status:** Approved
**Version:** 1.0
**SDD ID:** SDD-004
**Governed by:** ARCH-000, RFC-003, RFC-007, RFC-009, ADR-004, ADR-005, ADR-006, DS-001

---

## 1. Subsystem Focus

Coordinates the Alpha 0.5 cross-cutting implementation across:
1. **Kernel Additions (`src/kernel/`):** `LocalServiceRegistry` (`RFC-003`) and domain-agnostic `AttentionCommandQueue` (`RM-001 §8.2`), remaining 100% free of domain nouns.
2. **Platform Services & AI Ports (`src/services/`, `src/ai/`):** `StorageService`, `KnowledgeSearchService`, `AiProviderPort` + deterministic `LocalHeuristicAiProvider` (`Phase 7` zero-network seam).
3. **Phase 3/4/6 Engines (`src/engines/`):** Updated calibrated `AgencyModel` (`RFC-007`) plus `DecisionEngine`, `AttentionEngine`, `ContextEngine`, `MissionEngine`, `ReflectionEngine`, and `KnowledgeEngine` (`RFC-009`).
4. **Interaction & Multi-View Dashboard (`src/interaction/`, `src/web/`):** Single-page vanilla ES-module views (`HOME`, `COGNITION`, `EXECUTION`, `KNOWLEDGE`, `DECISIONS`, `REFLECT`, `SEARCH`, `SYSTEM`, `SETTINGS`) backed by `AurelianRuntime` and `SqliteDatabaseManager`.

---

## 2. Subsystem Dependency Direction

```text
src/web/ (SPA views, DS-001 tokens, Light/Dark/System themes)
   │  HTTP + SSE
src/interaction/ (AurelianRuntime, AurelianHttpServer, cross-engine intent workflows)
   │  Command / Query / Event
src/kernel/ (AurelianKernel: LocalServiceRegistry, AttentionCommandQueue, Buses)
   ├──► src/services/ (StorageService, KnowledgeSearchService, AiService)
   └──► src/engines/  (Agency, Decision, Attention, Context, Mission, Reflection, Knowledge)
             │
             └──► src/storage/ (IRepository<T>, InMemoryRepository, SqliteRepository, Backup/Vault)
```

---

## 3. Interaction Workflows (`AurelianRuntime`)

To preserve `ARCH-000 §8` (engines never call each other directly), cross-engine reactions live cleanly in `AurelianRuntime` via Kernel primitives:
* When `TaskStatusUpdated` transitions a task to `completed`, the Interaction coordinator may optionally register a positive `execution` observation on `AgencyEngine` (`AssessAgency`) with `causationId` linked to the task command.
* When `FocusSessionCompleted` finishes or `RecordInterruption` exceeds threshold, an `attention` observation feeds `AgencyEngine`.
* When `PromoteLessonToKnowledge` fires from `ReflectionEngine`, `AurelianRuntime` dispatches `AddKnowledgeItem` to `KnowledgeEngine`.
* When `SetOperatingMode` switches to `'Deep Work'` or `'Focus Mode'`, `AurelianRuntime` updates `kernel.setAttentionPolicy({ deferBackground: true })` so Kernel `AttentionCommandQueue` holds `background` commands while `critical`/`focused`/`normal` commands run immediately!

---

## 4. Presentation Architecture (`src/web/`)

* **Routing & Accessibility (`WCAG 2.2 AA`):** Hash/state view navigation (`#home`, `#cognition`, `#execution`, `#knowledge`, `#decisions`, `#reflect`, `#search`, `#system`, `#settings`), `<main>` landmarks, `aria-current="page"`, keyboard shortcuts (`Ctrl/Cmd+K` command palette, `Esc` dismiss), focus-visible outlines (`2px solid var(--color-focus)`), and `prefers-reduced-motion` support.
* **Themes (`DS-001 §9`):** `:root[data-theme="light" | "dark" | "system"]` supporting explicit user preference persisted locally via `localStorage` and controlled from `SETTINGS`.
* **Visualizations:** Semantic SVG agency radar/bar trajectories and `DS-001 §19` dot matrices built strictly from DOM/SVG nodes (zero external chart libraries).
