# STD-002: Document Writing Standard

**Status:** Approved
**Version:** 1.0
**Standard ID:** STD-002
**Governed by:** MSS v1.0 (§9, §25), STD-001, AGENTS.md

---

## 1. Scope

Defines the structural rules, formatting conventions, traceability requirements, and Artifact Singularity discipline governing all AURELIAN Platform specifications and documentation.

---

## 2. The Artifact Singularity Rule

Every document has **exactly one purpose** and must not duplicate the normative ownership of another artifact:

| Artifact | Purpose | Canonical Location & Template |
| :--- | :--- | :--- |
| **MSS** | Platform constitution, invariants, principles (frozen) | `specifications/mss/MSS_v1.0.md` |
| **ADR** | Architectural decision and rationale (*Why?*) | `decisions/adrs/ADR-XXX_*.md` (`templates/ADR.template.md`) |
| **ARCH** | Layer topology and structural boundaries (*How does it fit?*) | `specifications/architecture/ARCH-XXX_*.md` (`templates/ARCH.template.md`) |
| **RFC** | Behavioral contracts, commands, queries, events (*What must it do?*) | `specifications/rfcs/RFC-XXX_*.md` (`templates/RFC.template.md`) |
| **RM** | Runtime states, transition graphs, failure semantics | `specifications/runtime/RM-XXX_*.md` (`templates/RM.template.md`) |
| **SDD** | Implementation modules, schemas, verification gates | `specifications/implementation/SDD-XXX_*.md` (`templates/SDD.template.md`) |
| **PRD** | User outcomes, stories, UX constraints | `templates/PRD.template.md` |
| **STD / ONT** | Cross-cutting vocabulary, writing rules, domain ontology | `standards/` |
| **DOC** | Operational handbooks for users, integrators, and maintainers | `docs/` |

When documents conflict, precedence follows `AGENTS.md`:
`AGENTS.md` → `ADR` → `ARCH` / `RFC` / `RM` → `SDD` → `Code`.

---

## 3. Formatting & Style Rules

1. **Markdown Only:** All specifications and handbooks are plain UTF-8 Markdown (`.md`) without proprietary binary formats (`ADR-004`).
2. **Metadata Header:** Normative specs begin with `Status` (`Draft | Proposed | Review | Approved | Frozen | Superseded`), `Version`, document ID, and `Governed by` references.
3. **Hierarchical Headings:** One `# H1` title matching the document ID and name, followed by numbered `## H2` major sections and `### H3` subsections.
4. **Canonical Terms:** Use only `STD-001` terms and `ONT-001` entity names. Wrap runtime identifiers, command/query/event names, file paths, and symbols in backticks.
5. **Diagrams:** Prefer fenced ASCII/UTF-8 box diagrams (` ```text `) so specs remain readable offline in any editor or terminal.
6. **Conciseness & Honesty (`ADR-006 §10`, `MSS §12.1`):** State observed behavior, exact limits, and real module boundaries. Never pad documents with speculative abstractions or imply unimplemented capabilities exist in code when they belong to a future milestone.

---

## 4. Traceability & Review Requirements (`MSS §25`)

* Every **ADR** must cite affected `MSS` principles/sections, evaluate rejected alternatives, and record tradeoffs and risks.
* Every **RFC** must cite governing `ADR`s and `ARCH` specs, and explicitly declare **Excluded Scope** (`ARB Note`).
* Every **PR / implementation milestone** must cite its governing `RFC` and pass executable verification (`npm run verify`) before updating `PROGRESS.md`.
* Every **Architecture Review** uses `templates/Review.template.md` (`REV-XXX`) and enforces the ARB Veto Rule: any proposal that violates the Constitution, introduces hidden coupling, duplicates an existing concept, or lacks justification must be rejected with a simpler alternative.
