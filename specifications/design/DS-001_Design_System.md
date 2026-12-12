# DS-001: AURELIAN OS Interface Design System

**Status:** Approved
**Version:** 1.0
**Design System ID:** DS-001
**Governed by:** MSS v1.0 (Constitutional Principles), ADR-003 (Agency Over Automation), ADR-006 (Presentation Tier)

---

## 0. Provenance and Standing

This document is the AURELIAN OS Interface Design System as issued by the product owner, stored
**verbatim** from the title block onward so that it is citable, reviewable, and governable rather
than paraphrased. Implementation work references its section numbers directly, and a change to the
visual language is a change to this file.

**What this document governs.** Presentation only: visual language, tokens, component anatomy,
interaction states, accessibility criteria, and the anti-patterns the implementation must reject.

**What it does not govern.** It does not authorise any runtime dependency. ADR-004 (zero runtime
dependencies, permanently) is unaffected by this document. The header's "web application" framing
and the font guidance in §10.2 are satisfied by ADR-006, which records the zero-dependency
presentation tier chosen to implement this system, including why the proprietary NType82 face named
in §10.2 is replaced by an open-licence equivalent rather than imitated.

**Known internal quirks, retained deliberately.** §13 contains inconsistent whitespace in the
`grid.gutter.tablet` line, and §22 in the `inputs` line. Both are preserved rather than silently
corrected, so this file remains a faithful record of what was approved. Implementations follow the
values, not the whitespace.

**Data honesty applies to this document too.** §72, §73, §96 and §97 forbid implying data the system
does not have. At the time of writing the Cognitive Kernel exposes real typed telemetry
(`KernelMetrics`, `KernelHealth`, `Event`, `KernelState` in `src/kernel/interfaces/index.ts`),
whereas the Agency Engine (Phase 3), persistence (Phase 5) and the Agency Score Model (RFC-007) do
not exist yet. Every Agency, Focus, Commitment, Decision and Intervention figure rendered before
those land must therefore be labelled as prototype data. The illustrative numbers used throughout
the sections below (`78`, `06:20`, `72%`, `03 ACTIVE`) are **anatomy examples, not data contracts**.
See ADR-006 §10.

---

# AURELIAN OS
## Cognitive Operating System Interface Design System
### Design System Specification
**Version:** 1.0
**Status:** Implementation Ready
**Product:** AURELIAN OS
**Design Direction:** Nothing OS inspired, cognitive instrumentation, modular system UI
**Primary Surface:** Web application and desktop cognitive operating system interface
**Design Philosophy:** Minimal, technical, measurable, human-centered
**Accessibility Target:** WCAG 2.2 AA
---
# 1. Mission
Create an implementation-ready, token-driven interface system for AURELIAN OS that makes the underlying cognitive architecture visible through a disciplined visual language.
AURELIAN OS must look and behave like a **cognitive operating system**, not like a generic productivity application, SaaS dashboard, AI chatbot, or conventional task manager.
The interface must communicate:
* Cognitive state.
* Human agency.
* System activity.
* Decisions.
* Commitments.
* Attention.
* Reflection.
* Knowledge.
* Execution.
* System signals.
* Failures.
* Interventions.
* Progress.
* Temporal patterns.
The visual system must combine:
* Nothing-inspired monochrome UI.
* Dot matrix visual language.
* Swiss-inspired information hierarchy.
* Instrumentation-oriented dashboards.
* Modular cards.
* Circular state indicators.
* Technical typography.
* Controlled red accents.
* Large numerical information.
* Sparse interface chrome.
* High information density without visual clutter.
AURELIAN must feel like a **precision instrument for thinking and acting**.
---
# 2. Product Context
## Product
AURELIAN OS is a personal cognitive operating system designed to improve:
* Thinking.
* Learning.
* Decision-making.
* Execution.
* Reflection.
* Personal agency.
The interface must therefore prioritize **agency over automation**.
The system may observe, analyze, recommend, classify, predict, summarize, and intervene.
The user remains the decision-maker.
The UI must never visually imply that the system owns the user's decisions.
---
# 3. Design Intent
The primary design intent is:
> **Turn abstract cognitive processes into visible, measurable, understandable system instruments.**
AURELIAN must make invisible processes visible.
Examples:
| Abstract concept | UI representation                       |
| ---------------- | --------------------------------------- |
| Agency           | Circular score instrument               |
| Attention        | Dot matrix or distribution field        |
| Focus            | Time instrument                         |
| Commitment       | Structured activity card                |
| Decision         | Decision state module                   |
| Reflection       | Timeline or journal module              |
| Knowledge        | Network or structured information field |
| Cognitive load   | Density visualization                   |
| System activity  | Event stream                            |
| Failure          | Red system signal                       |
| Intervention     | Red action surface                      |
| Progress         | Dot trajectory                          |
| Consistency      | Streak or trajectory indicator          |
| System health    | Kernel status instrument                |
---
# 4. Design Personality
AURELIAN must communicate the following personality traits.
## 4.1 Precise
Every visual element must have a purpose.
The UI must avoid decorative elements that do not communicate information, hierarchy, state, or interaction.
## 4.2 Calm
The system must not constantly demand attention.
Red must remain meaningful.
Animation must remain restrained.
Notifications must remain intentional.
## 4.3 Technical
The interface should feel engineered.
Use:
* Monospace typography.
* Technical labels.
* Numerical displays.
* Dot matrices.
* System identifiers.
* Status indicators.
* Compact metadata.
* Structured information.
## 4.4 Human
Despite its technical appearance, AURELIAN must remain understandable.
The system must explain:
* What happened.
* Why it matters.
* What the system recommends.
* What the user can do.
* What the user controls.
## 4.5 Instrumental
AURELIAN should feel like a collection of cognitive instruments.
It must not feel like a collection of generic cards.
---
# 5. Brand Relationship
AURELIAN may draw visual inspiration from Nothing OS, especially:
* Monochrome surfaces.
* Red accent color.
* Dot matrix typography.
* Dot-based visualization.
* Rounded modular components.
* Circular instruments.
* Minimal iconography.
* Technical visual language.
* High contrast.
* Sparse layouts.
AURELIAN must not become a visual clone of Nothing OS.
The visual language must evolve into an independent AURELIAN identity.
The following elements should distinguish AURELIAN:
* Cognitive metrics.
* Agency-centric information architecture.
* System instrumentation.
* Cognitive event streams.
* Decision interfaces.
* Agency trajectories.
* System state visualization.
* Human intervention controls.
* AURELIAN-specific dot language.
* Kernel-oriented UI.
---
# 6. Core Design Principle
## The Interface Is an Instrument
Every major UI element must answer at least one of these questions:
1. What is happening?
2. What changed?
3. Why does it matter?
4. What requires attention?
5. What can I decide?
6. What can I do?
7. What does the system know?
8. What does the system not know?
9. What is the current state?
10. What happened previously?
If a component cannot answer one of these questions, it should not exist in the primary interface.
---
# 7. Visual Grammar
AURELIAN uses a controlled visual grammar.
## 7.1 Shapes
### Circles
Circles represent:
* State.
* Measurement.
* Direction.
* Time.
* System status.
* Continuous variables.
Examples:
* Agency Score.
* Clock.
* Focus timer.
* Compass.
* System health.
### Rounded rectangles
Rounded rectangles represent:
* Information.
* Events.
* Analytics.
* Tasks.
* Decisions.
* Notes.
* System output.
### Pills
Pills represent:
* Actions.
* Filters.
* Status.
* Modes.
* Compact controls.
### Large circular controls
Large circles represent:
* Primary system actions.
* Recording.
* Starting focus.
* Triggering an intervention.
* Capturing an event.
### Dot matrices
Dot matrices represent:
* Time.
* Density.
* Progress.
* Probability.
* Activity.
* Trends.
* Cognitive state.
---
# 8. Color System
## 8.1 Base palette
```text
color.black          = #111111
color.black.strong   = #080808
color.black.soft     = #1B1B1B
color.white          = #FFFFFF
color.white.soft     = #F7F7F7
color.white.warm     = #F2F2F2
color.gray.50        = #F4F4F4
color.gray.100       = #E8E8E8
color.gray.200       = #D4D4D4
color.gray.300       = #B8B8B8
color.gray.400       = #999999
color.gray.500       = #777777
color.gray.600       = #5D5D5D
color.gray.700       = #414141
color.gray.800       = #292929
color.gray.900       = #1A1A1A
color.red            = #E52525
color.red.dark       = #C91818
color.red.light      = #F04A4A
color.red.soft       = #FFE5E5
```
## 8.2 Semantic colors
```text
color.semantic.background       = color.gray.100
color.semantic.surface          = color.white
color.semantic.surface.dark     = color.black
color.semantic.surface.raised   = color.white
color.semantic.surface.sunken   = color.gray.50
color.semantic.text.primary     = color.black
color.semantic.text.secondary   = color.gray.600
color.semantic.text.muted       = color.gray.500
color.semantic.text.inverse     = color.white
color.semantic.border.default   = color.gray.200
color.semantic.border.strong    = color.gray.300
color.semantic.accent           = color.red
color.semantic.accent.surface   = color.red.soft
color.semantic.focus            = color.red
color.semantic.error            = color.red
color.semantic.warning          = color.red
color.semantic.intervention     = color.red
```
## 8.3 Color rules
Red must represent meaningful system state.
Red must be used for:
* Intervention.
* Critical attention.
* Active selection.
* Errors.
* Important changes.
* Active system events.
* High-priority actions.
* Recording state.
* Decision confirmation where appropriate.
Red must not be used as:
* Decorative background noise.
* Random card color.
* General page accent on every component.
* Large areas without semantic meaning.
A page should normally contain significantly more black, white, and gray than red.
---
# 9. Dark and Light Modes
AURELIAN must support both light and dark presentation.
## 9.1 Light mode
Primary background:
```text
#E8EAED
```
Primary surfaces:
```text
#FFFFFF
```
Dark modules:
```text
#111111
```
Red:
```text
#E52525
```
Light mode should feel like a physical system board containing instruments.
## 9.2 Dark mode
Primary background:
```text
#0B0B0B
```
Primary surface:
```text
#111111
```
Secondary surface:
```text
#1B1B1B
```
Text:
```text
#F5F5F5
```
Muted text:
```text
#999999
```
Red:
```text
#E52525
```
Dark mode must not simply invert the light interface.
Surface hierarchy must remain visible.
---
# 10. Typography
## 10.1 Typography philosophy
Typography must combine:
* Technical character.
* High legibility.
* Numerical clarity.
* Strong hierarchy.
Use a primary sans-serif font for interface text.
Use a monospace or dot-matrix-inspired font for:
* Metrics.
* Clocks.
* Numerical values.
* System identifiers.
* Technical labels.
* Data visualization labels.
## 10.2 Recommended token structure
```text
font.family.primary        = "NType82-Regular", sans-serif
font.family.mono           = "JetBrains Mono", "IBM Plex Mono", monospace
font.family.display        = "NType82-Regular", sans-serif
font.family.numeric        = "JetBrains Mono", monospace
```
If the exact Nothing font is unavailable, the implementation must use an available equivalent rather than attempting to imitate proprietary typography through image assets.
## 10.3 Base typography
```text
font.size.base             = 16px
font.weight.base           = 400
font.lineHeight.base       = 1.4
```
## 10.4 Typography scale
```text
font.size.xxs              = 10px
font.size.xs               = 11px
font.size.sm               = 13px
font.size.md               = 16px
font.size.lg               = 20px
font.size.xl               = 28px
font.size.2xl              = 40px
font.size.3xl              = 56px
font.size.4xl              = 72px
font.size.display          = 96px
```
## 10.5 Weights
```text
font.weight.regular        = 400
font.weight.medium         = 500
font.weight.semibold       = 600
font.weight.bold           = 700
```
The interface should avoid excessive use of bold.
Large numbers should communicate importance through size and spacing before weight.
---
# 11. Typography Rules
System labels should use uppercase text where appropriate.
Example:
```text
AGENCY
SYSTEM STATUS
ACTIVE COMMITMENTS
LAST INTERVENTION
COGNITIVE LOAD
```
Primary information should use normal case when readability matters.
Example:
```text
Your focus has increased for three consecutive days.
```
Technical identifiers may use uppercase.
Example:
```text
EVENT.COGNITION.0042
DECISION.USER.0018
KERNEL.SIGNAL.019
```
The UI must not use uppercase paragraphs.
The UI should use monospace typography for numerical instruments.
---
# 12. Spacing System
Use a consistent spacing scale.
```text
space.1      = 4px
space.2      = 8px
space.3      = 12px
space.4      = 16px
space.5      = 20px
space.6      = 24px
space.7      = 32px
space.8      = 40px
space.9      = 48px
space.10     = 64px
space.11     = 80px
space.12     = 112px
```
Components must use semantic spacing tokens.
One-off spacing values must not be introduced without design-system approval.
---
# 13. Layout Grid
Desktop layouts should use a flexible grid.
Recommended:
```text
grid.columns.desktop       = 12
grid.gutter.desktop        = 16px
grid.margin.desktop        = 32px
grid.columns.tablet        = 8
grid.gutter.tablet        = 16px
grid.margin.tablet         = 24px
grid.columns.mobile        = 4
grid.gutter.mobile         = 12px
grid.margin.mobile         = 16px
```
The interface should feel modular rather than conventionally columnar.
Cards may span:
* 2 columns.
* 3 columns.
* 4 columns.
* 6 columns.
* 8 columns.
* 12 columns.
Large cognitive instruments should receive larger visual space.
---
# 14. Radius
```text
radius.none        = 0px
radius.xs          = 6px
radius.sm          = 10px
radius.md          = 16px
radius.lg          = 24px
radius.xl          = 32px
radius.pill        = 999px
radius.circle      = 50%
```
The primary AURELIAN card radius should normally be:
```text
radius.md = 16px
```
Large hero modules may use:
```text
radius.lg = 24px
```
Buttons should generally use:
```text
radius.pill = 999px
```
Circular instruments must use true circular geometry.
---
# 15. Borders
Borders should remain subtle.
```text
border.width.thin       = 1px
border.color.default    = #D4D4D4
border.color.dark       = #292929
border.color.active     = #E52525
```
The system must not rely on borders to separate every element.
Spacing and surface contrast should provide most hierarchy.
---
# 16. Shadows
AURELIAN should use restrained shadows.
```text
shadow.none     = none
shadow.sm       = 0 2px 8px rgba(0,0,0,0.08)
shadow.md       = 0 8px 20px rgba(0,0,0,0.12)
shadow.lg       = 0 16px 40px rgba(0,0,0,0.16)
```
Shadows should establish elevation.
They must not create a floating glassmorphism aesthetic.
---
# 17. Motion
Motion must communicate system change.
It must not exist purely for decoration.
```text
motion.duration.instant     = 100ms
motion.duration.fast        = 180ms
motion.duration.normal      = 240ms
motion.duration.slow        = 400ms
motion.duration.system      = 600ms
```
Recommended easing:
```text
motion.ease.standard        = cubic-bezier(0.2, 0, 0, 1)
motion.ease.emphasized      = cubic-bezier(0.16, 1, 0.3, 1)
```
## Motion rules
Hover transitions should use approximately 180ms.
Opening a panel should use approximately 240ms.
Major dashboard transitions may use approximately 400ms.
System data visualization updates should use controlled interpolation.
The UI must not continuously animate static information.
The UI must respect:
```text
prefers-reduced-motion
```
When reduced motion is enabled, transitions must become instantaneous or near-instantaneous.
---
# 18. Iconography
Icons must be:
* Simple.
* Geometric.
* Monochrome.
* Consistent.
* Recognizable at small sizes.
Recommended icon sizes:
```text
icon.xs       = 12px
icon.sm       = 16px
icon.md       = 20px
icon.lg       = 24px
icon.xl       = 32px
icon.display  = 48px
```
Icons must not carry meaning through color alone.
Red may reinforce state, but the icon itself must remain understandable without color.
---
# 19. Dot Matrix Language
The dot matrix is a core AURELIAN visual primitive.
It should represent measurable system information.
## 19.1 Dot tokens
```text
dot.size.xs       = 2px
dot.size.sm       = 3px
dot.size.md       = 4px
dot.size.lg       = 6px
dot.gap.xs        = 2px
dot.gap.sm        = 4px
dot.gap.md        = 6px
```
## 19.2 Dot states
```text
dot.inactive      = gray.300
dot.active        = black
dot.important     = red
dot.disabled      = gray.200
```
## 19.3 Dot matrix uses
The system may use dot matrices for:
* Agency trajectory.
* Weekly activity.
* Focus history.
* Cognitive load.
* Decision confidence.
* Habit consistency.
* System event frequency.
* Learning activity.
* Temporal heatmaps.
The implementation must include legends where interpretation is not obvious.
---
# 20. AURELIAN Visual Signals
AURELIAN should establish a consistent vocabulary.
```text
● ACTIVE
○ INACTIVE
● RED = INTERVENTION
● GRAY = DORMANT
→ DIRECTION
↑ IMPROVEMENT
↓ DECLINE
! ATTENTION
× FAILURE
+ CREATED
```
These symbols must remain supplementary.
Critical information must not depend on symbols alone.
---
# 21. Surface Architecture
AURELIAN uses five primary surface levels.
## Level 0: Background
The application canvas.
```text
surface.background
```
## Level 1: Base module
Normal cards and instruments.
```text
surface.primary
```
## Level 2: Raised module
Important modules requiring stronger separation.
```text
surface.raised
```
## Level 3: System module
Dark technical surfaces.
```text
surface.system
```
## Level 4: Intervention
Red surfaces used for active system intervention.
```text
surface.intervention
```
---
# 22. Component Density
The interface should maintain a deliberately high information density.
Recommended density targets:
```text
navigation       = 100
cards            = 80
buttons          = 30
links            = 15
inputs            = 3
lists             = 2
```
These values represent relative design density rather than literal screen counts.
Navigation should remain compact.
Cards should carry meaningful information.
Buttons should remain visually prominent.
Inputs should not dominate the interface.
Lists should remain highly scannable.
---
# 23. Navigation
## Anatomy
```text
[ AURELIAN ]
HOME
COGNITION
EXECUTION
KNOWLEDGE
DECISIONS
REFLECTION
SYSTEM
```
Optional secondary navigation:
```text
SEARCH
COMMAND
PROFILE
SETTINGS
```
## Navigation rules
Navigation must:
* Remain visually quiet.
* Clearly identify the current section.
* Use red for the active destination where appropriate.
* Avoid excessive nested menus.
* Support keyboard navigation.
* Preserve state when navigating.
* Provide accessible labels.
The navigation should feel like an OS subsystem rather than a website header.
---
# 24. Home Screen
The home screen is the primary cognitive control surface.
It should provide:
1. Current agency state.
2. Current focus state.
3. Important commitments.
4. Recent cognitive events.
5. Current interventions.
6. System status.
7. Meaningful trends.
The home screen must not attempt to display every available metric.
The home screen should prioritize what requires attention now.
---
# 25. Agency Score Module
## Purpose
Display the user's current Agency Score.
## Anatomy
```text
┌─────────────────────┐
│ AGENCY              │
│                     │
│       78            │
│                     │
│    CURRENT SCORE    │
│                     │
│     ↑ 6%            │
└─────────────────────┘
```
Alternative circular form:
```text
       ┌─────────┐
     /             \
    |      78       |
    |     AGENCY    |
     \             /
       └─────────┘
```
## Rules
The score must be visually dominant.
The score must use the numeric display font.
The module should display trend information where available.
The module must provide contextual explanation.
Example:
```text
78
AGENCY
↑ 6% from previous period
```
The UI must not imply that the score represents absolute human worth.
The score should represent a system-defined measurement model.
---
# 26. Focus Instrument
The Focus instrument must communicate:
* Current focus state.
* Duration.
* Session status.
* Start or stop control.
* Optional interruption count.
Example:
```text
FOCUS
06:20
ACTIVE
● ● ● ● ● ●
```
A circular timer may be used.
The active state should use red.
The user must be able to start, pause, resume, and stop the session.
Keyboard shortcuts may be provided.
---
# 27. Commitment Module
## Purpose
Represent commitments the user has chosen.
Example:
```text
ACTIVE COMMITMENTS
03
01  Finish research methodology
02  Complete CAT practice set
03  Review system architecture
```
Each commitment should display:
* Title.
* Status.
* Priority.
* Due date.
* Progress.
* Optional agency relationship.
The system should avoid excessive metadata.
---
# 28. Decision Module
AURELIAN must treat decisions as first-class objects.
Example:
```text
DECISION
Should Chronicle Finance
pivot toward quantitative trading?
CONFIDENCE
72%
EVIDENCE
06 SOURCES
STATUS
UNDER REVIEW
[ INSPECT ]
[ DECIDE ]
```
The interface must distinguish:
* Recommendation.
* Evidence.
* User decision.
* System confidence.
The system must never present AI confidence as certainty.
---
# 29. Intervention Module
Interventions are system actions intended to influence behavior or attention.
Example:
```text
INTERVENTION
Your active commitments increased
from 4 to 9 in the last 3 days.
This may reduce completion probability.
RECOMMENDED ACTION
Reduce active commitments to 5.
[ REVIEW ]
[ ACCEPT ]
[ DISMISS ]
```
Intervention modules must be visually recognizable.
Red should be used sparingly.
The user must always retain control over consequential interventions.
---
# 30. Event Stream
The event stream represents system activity.
Example:
```text
SYSTEM EVENTS
11:03:42
COMMITMENT.CREATED
10:48:11
FOCUS.SESSION.COMPLETED
10:21:07
DECISION.REVIEWED
09:54:32
INTERVENTION.DISMISSED
```
Events should be chronological.
Events should use compact typography.
Technical event identifiers may use monospace.
Human-readable descriptions should remain available.
---
# 31. Kernel Status
The kernel status component represents the health of the cognitive system.
Example:
```text
KERNEL
● ACTIVE
EVENT BUS              042
SIGNALS                018
FAILURES               003
PENDING                 01
LAST EVENT
USER.COMMITMENT.CREATED
11:02:43
```
The kernel status must remain informational.
It must not expose unnecessary technical implementation details to normal users.
Advanced users may access deeper system diagnostics.
---
# 32. System Status Indicator
Use a compact state model.
```text
● ACTIVE
○ IDLE
● ATTENTION
× FAILURE
```
Color must not be the only indicator.
Each state must include text or accessible semantic labeling.
---
# 33. Notes
Notes should use a modular interface.
Example:
```text
NOTES
PINNED
┌─────────────┐
│ Research    │
│ Questions   │
└─────────────┘
┌─────────────┐
│ Ideas       │
│ for Alpha   │
└─────────────┘
```
Notes may support:
* Pinning.
* Tags.
* Search.
* Folders.
* Attachments.
* Editing.
* Sharing.
* Archive.
* Delete.
The visual system should preserve the modular Nothing-inspired composition.
---
# 34. Search
Search should feel like an OS command interface.
Example:
```text
SEARCH AURELIAN
> agency
> decisions
> commitments
> events
```
The search system should search across:
* Notes.
* Decisions.
* Commitments.
* Events.
* Knowledge.
* Reflections.
* Projects.
Search results should clearly identify their object type.
---
# 35. Command Interface
AURELIAN should support a command interface where appropriate.
Example:
```text
COMMAND
> create commitment
> start focus
> review decisions
> inspect agency
> capture reflection
```
Commands should be human-readable.
The system should provide suggestions without forcing command syntax.
---
# 36. Cards
## Anatomy
```text
┌────────────────────────────┐
│ LABEL                STATE  │
│                            │
│ PRIMARY VALUE              │
│                            │
│ Secondary information      │
│                            │
│ ACTION                     │
└────────────────────────────┘
```
Every card must have a clear hierarchy.
Cards must not become containers for unrelated information.
---
# 37. Card Variants
Required variants:
```text
card.default
card.dark
card.metric
card.system
card.intervention
card.empty
card.loading
card.error
card.disabled
```
---
# 38. Buttons
Buttons must use semantic variants.
```text
button.primary
button.secondary
button.ghost
button.danger
button.icon
button.pill
```
## Primary
Use for the most important action.
```text
[ ACCEPT ]
```
## Secondary
Use for supporting actions.
```text
[ INSPECT ]
```
## Ghost
Use for low-emphasis actions.
```text
[ CANCEL ]
```
## Danger
Use for destructive actions.
```text
[ DELETE ]
```
Red must not automatically mean danger.
In AURELIAN, red also represents intervention and active system state.
The text and context must establish the meaning.
---
# 39. Button States
Every button must define:
* Default.
* Hover.
* Focus-visible.
* Active.
* Disabled.
* Loading.
* Error.
Example:
```text
DEFAULT
Black background, white text.
HOVER
Slight surface shift.
FOCUS
Visible red focus ring.
ACTIVE
Pressed surface state.
DISABLED
Reduced contrast and interaction.
LOADING
Preserve button dimensions.
ERROR
Display error without causing layout shift.
```
---
# 40. Inputs
Inputs should remain visually minimal.
Example:
```text
┌─────────────────────────────┐
│ Search decisions...         │
└─────────────────────────────┘
```
Inputs must support:
* Label.
* Placeholder.
* Value.
* Focus.
* Validation.
* Error.
* Disabled.
* Loading.
* Help text.
Placeholder text must not replace labels.
---
# 41. Forms
Forms should use clear grouping.
Example:
```text
DECISION
Decision title
[________________________]
Context
[________________________]
Confidence
[ 72% ]
Evidence
[________________________]
[ SAVE DECISION ]
```
Forms must avoid unnecessary fields.
Long forms should be divided into meaningful sections.
---
# 42. Tables
Tables should be used only when users need comparison across multiple records.
Tables should remain monochrome.
Red may highlight:
* Important change.
* Failure.
* Intervention.
* Selected row.
Tables must support horizontal scrolling on smaller screens.
Column headings must remain accessible.
---
# 43. Lists
Lists should prioritize scanability.
Example:
```text
DECISIONS
01  Chronicle Finance pivot
    UNDER REVIEW
    72%
02  Research methodology
    DECIDED
    91%
03  Internship direction
    ARCHIVED
    84%
```
Lists should use consistent row heights.
---
# 44. Empty States
Empty states must explain the absence of information.
Bad:
```text
Nothing here.
```
Good:
```text
NO ACTIVE COMMITMENTS
You have not created any commitments
for this period.
[ CREATE COMMITMENT ]
```
The empty state must always explain:
* What is empty.
* Why it matters.
* What the user can do next.
---
# 45. Loading States
Loading states should preserve layout.
Use:
* Placeholder geometry.
* Subtle motion.
* Dot indicators.
* System status.
Avoid large spinning loaders.
Example:
```text
AGENCY
● ● ●
CALCULATING
```
Loading states must not cause major layout shifts.
---
# 46. Error States
Errors must explain:
1. What failed.
2. Whether user data is safe.
3. What the user can do.
Example:
```text
SYSTEM ERROR
Agency analysis could not be completed.
Your existing data has not been modified.
[ RETRY ]
[ VIEW SYSTEM STATUS ]
```
Errors must not expose raw stack traces in the primary UI.
---
# 47. Responsive Design
## Desktop
Desktop should expose the full modular composition.
Recommended:
* 12-column grid.
* Multiple instruments visible simultaneously.
* Persistent navigation.
* Large metric cards.
* Multi-panel views.
## Tablet
Use:
* 8-column grid.
* Reduced card spans.
* Collapsible navigation.
* Simplified instrumentation.
## Mobile
Use:
* 4-column grid.
* Single-column flow where necessary.
* Horizontal instrument scrolling only where it improves usability.
* Bottom navigation when appropriate.
Mobile must preserve hierarchy.
It must not simply shrink desktop components.
---
# 48. Mobile Composition
A mobile AURELIAN screen may use:
```text
┌────────────────────────┐
│ AURELIAN         11:03 │
│                        │
│ ┌────────────────────┐ │
│ │       78           │ │
│ │      AGENCY        │ │
│ └────────────────────┘ │
│                        │
│ ┌─────────┐ ┌────────┐ │
│ │ FOCUS   │ │ EVENTS │ │
│ │ 06:20   │ │  04    │ │
│ └─────────┘ └────────┘ │
│                        │
│ ┌────────────────────┐ │
│ │ INTERVENTION       │ │
│ │                    │ │
│ │ Reduce active      │ │
│ │ commitments.       │ │
│ └────────────────────┘ │
│                        │
│ HOME COGNITION SYSTEM  │
└────────────────────────┘
```
---
# 49. Touch Interaction
Touch targets must be at least:
```text
44px × 44px
```
Preferred target:
```text
48px × 48px
```
Spacing between adjacent touch targets must prevent accidental activation.
Swipe gestures may be used for:
* Lists.
* Cards.
* Navigation.
Critical actions must never depend exclusively on swipe gestures.
---
# 50. Keyboard Interaction
All interactive components must support keyboard interaction.
Required behavior:
```text
Tab
Shift + Tab
Enter
Space
Escape
Arrow keys where appropriate
```
Focus order must match visual and semantic order.
Keyboard users must never become trapped inside a component unless the component intentionally represents a modal interaction.
---
# 51. Focus States
Focus-visible states must be obvious.
Recommended:
```text
outline: 2px solid #E52525
outline-offset: 3px
```
Focus indicators must not rely on subtle shadows.
Focus indicators must remain visible in both light and dark modes.
---
# 52. Accessibility
AURELIAN must target:
**WCAG 2.2 AA**
## Required rules
Interactive elements must have accessible names.
Images conveying information must have appropriate alternative text.
Decorative images must be ignored by assistive technologies.
Color must not be the only indicator of state.
Keyboard navigation must work across the entire application.
Focus indicators must remain visible.
Text must maintain required contrast.
Motion must respect reduced-motion preferences.
Forms must expose labels and validation states.
Dynamic system updates must be announced appropriately.
---
# 53. Accessibility Acceptance Criteria
Every component must pass:
```text
[ ] Can be operated entirely with keyboard.
[ ] Focus state is visible.
[ ] Focus order is logical.
[ ] Screen reader name is meaningful.
[ ] State is available without color.
[ ] Contrast meets WCAG 2.2 AA.
[ ] Touch target is at least 44px.
[ ] Reduced motion is supported.
[ ] Error state is programmatically associated.
[ ] Loading state does not create inaccessible content.
```
---
# 54. Cognitive Accessibility
AURELIAN must minimize unnecessary cognitive burden.
The interface should:
* Use predictable layouts.
* Preserve navigation position.
* Avoid unexpected changes.
* Keep terminology consistent.
* Avoid excessive notifications.
* Explain system recommendations.
* Distinguish observation from recommendation.
* Distinguish recommendation from decision.
* Preserve user control.
The system must not create anxiety through aggressive alerts.
---
# 55. AI Interface Rules
AI-generated information must be visually distinguishable from user-authored information.
Use:
```text
SYSTEM ANALYSIS
SYSTEM RECOMMENDATION
SYSTEM SUMMARY
```
Do not use:
```text
TRUTH
ANSWER
CORRECT DECISION
```
AI output must communicate uncertainty where uncertainty exists.
Example:
```text
SYSTEM ANALYSIS
Confidence: 72%
The current pattern suggests that
your active commitments may be
exceeding your recent completion capacity.
[ INSPECT EVIDENCE ]
```
The user must be able to inspect supporting information where appropriate.
---
# 56. Human Agency Rules
AURELIAN must always preserve the distinction between:
```text
SYSTEM OBSERVES
SYSTEM INTERPRETS
SYSTEM RECOMMENDS
USER DECIDES
SYSTEM RECORDS
```
The UI should explicitly communicate this sequence.
Example:
```text
OBSERVATION
7 active commitments.
ANALYSIS
Completion probability has declined.
RECOMMENDATION
Reduce active commitments.
DECISION
You decide whether to accept.
```
This distinction is fundamental to AURELIAN.
---
# 57. Data Visualization
Charts must remain visually consistent with the design system.
Preferred visualization styles:
* Dot matrices.
* Minimal line charts.
* Dot plots.
* Compact bars.
* Circular instruments.
* Sparklines.
* Numerical indicators.
Avoid:
* Heavy gradients.
* 3D charts.
* Decorative chart backgrounds.
* Excessive legends.
* Multiple competing colors.
---
# 58. Trend Indicators
Use:
```text
↑ 8%
↓ 4%
→ 0%
```
The trend indicator must include accessible text.
Example:
```text
↑ 8%
Agency increased by 8 percent.
```
The arrow must not be the only source of meaning.
---
# 59. Time Interface
Time is important to AURELIAN.
Use large numerical displays.
Example:
```text
11:03
FRIDAY
21 AUGUST
GMT+5:30
```
Use the numeric display style consistently across:
* Focus.
* Sessions.
* Events.
* Deadlines.
* System timestamps.
---
# 60. Calendar
The calendar should use modular cells.
Activity can be represented using dot intensity.
Example:
```text
MON  TUE  WED  THU  FRI  SAT  SUN
 ●    ●   ●●   ●●●   ●    ●    ○
```
Do not use excessive colors.
---
# 61. Notifications
Notifications must be classified.
```text
INFO
ATTENTION
INTERVENTION
ERROR
SUCCESS
```
The UI should prioritize only actionable notifications.
System activity that does not require user action should remain in the event stream.
---
# 62. Notification Example
```text
INTERVENTION
Your focus interruptions increased
by 31% this week.
[ REVIEW ]
```
Do not show:
```text
WARNING!!!
YOUR FOCUS IS GETTING WORSE!!!
```
The system must remain calm and precise.
---
# 63. System Language
AURELIAN should use concise technical language.
Preferred:
```text
ACTIVE
UNDER REVIEW
COMPLETED
PAUSED
ARCHIVED
PROCESSING
ATTENTION
INTERVENTION
```
Avoid vague language:
```text
Something happened
Oops
Looks like something went wrong
You may want to check this out
```
---
# 64. Content Tone
AURELIAN should sound:
* Concise.
* Neutral.
* Intelligent.
* Calm.
* Direct.
* Precise.
* Respectful.
The system should never sound:
* Overly enthusiastic.
* Manipulative.
* Infantilizing.
* Corporate.
* Motivational for the sake of motivation.
* Judgmental.
---
# 65. Copy Rules
Use short labels.
Prefer:
```text
CREATE DECISION
START FOCUS
REVIEW
INSPECT
ACCEPT
DISMISS
ARCHIVE
```
Avoid:
```text
Click here to create a new decision
```
Use sentence case for explanatory text.
Use uppercase selectively for system labels.
---
# 66. System Terminology
AURELIAN must maintain a controlled vocabulary.
| Term            | Meaning                                              |
| --------------- | ---------------------------------------------------- |
| Agency          | Ability to intentionally choose and act              |
| Commitment      | A user-defined obligation                            |
| Decision        | A deliberate choice                                  |
| Event           | A recorded system occurrence                         |
| Signal          | A detected pattern requiring interpretation          |
| Intervention    | A system recommendation intended to influence action |
| Reflection      | User examination of experience                       |
| Cognitive State | Current measurable state                             |
| Kernel          | Core system coordination layer                       |
| Memory          | Persisted cognitive information                      |
| Context         | Relevant environmental or temporal information       |
The interface must use these terms consistently.
---
# 67. Anti-Pattern: Generic SaaS Dashboard
Do not create:
```text
Top navbar
Left sidebar
Three KPI cards
Large blue chart
Recent activity table
```
This structure would make AURELIAN look like a generic analytics product.
Instead use:
```text
Agency instrument
Focus instrument
Cognitive trajectory
Intervention
Decision state
System events
Kernel status
```
---
# 68. Anti-Pattern: Excessive Red
Do not make:
* Every button red.
* Every card red.
* Every selected state red.
* Every metric red.
Red must retain semantic value.
---
# 69. Anti-Pattern: Glassmorphism
Do not use:
* Heavy blur.
* Transparent cards.
* Neon gradients.
* Glowing borders.
* Excessive backdrop filters.
AURELIAN should feel physical and technical.
---
# 70. Anti-Pattern: AI Chatbot UI
The primary interface must not become:
```text
Chat with AURELIAN
[ Ask anything... ]
```
AURELIAN is an operating system.
Conversation is one interface mechanism.
It is not the entire product.
---
# 71. Anti-Pattern: Dashboard Clutter
Do not display every available metric simultaneously.
The home screen should answer:
```text
What is happening?
What matters?
What requires attention?
What can I do?
```
Additional information belongs deeper in the system.
---
# 72. Anti-Pattern: Decorative Data
Do not create charts merely because they look technical.
Every visualization must represent real data.
Every chart must have a defined interpretation.
Every metric must have a defined source.
---
# 73. Anti-Pattern: False Precision
Do not display:
```text
Agency: 78.38291
```
unless the underlying model genuinely supports that precision.
Prefer:
```text
78
```
or:
```text
78%
```
Precision must reflect model confidence.
---
# 74. Anti-Pattern: Hidden System Logic
When a recommendation materially affects the user's behavior, the UI should provide enough explanation for the user to understand why it appeared.
The system should expose:
* Signal.
* Reason.
* Confidence.
* Recommendation.
Where appropriate.
---
# 75. Responsive Information Priority
When space decreases, remove information in this order:
1. Decorative metadata.
2. Secondary labels.
3. Non-critical trends.
4. Supporting descriptions.
5. Secondary controls.
Do not remove:
1. Primary action.
2. Current state.
3. Critical system information.
4. Error explanation.
5. User control.
---
# 76. Component State Matrix
Every component must define:
```text
default
hover
focus-visible
active
selected
disabled
loading
error
empty
success
```
Not every component needs every visual state, but the implementation must explicitly define which states apply.
---
# 77. State Example
For a commitment card:
```text
DEFAULT
Normal surface.
HOVER
Slight elevation.
FOCUS
Red focus outline.
SELECTED
Red state indicator.
ACTIVE
Dark surface.
DISABLED
Reduced interaction and muted text.
LOADING
Preserve card geometry.
ERROR
Show error state.
COMPLETED
Show completion state.
ARCHIVED
Reduced visual prominence.
```
---
# 78. Architecture-Oriented Visual Layers
AURELIAN should visually distinguish three major layers.
## Human Layer
Contains:
* Commitments.
* Decisions.
* Notes.
* Reflections.
* Goals.
## Cognitive Layer
Contains:
* Signals.
* Analysis.
* Agency.
* Attention.
* Patterns.
* Recommendations.
## System Layer
Contains:
* Kernel.
* Events.
* State.
* Processing.
* Failures.
* Diagnostics.
These layers should share the same visual language while maintaining clear semantic differences.
---
# 79. Human Layer Visual Language
Human-layer components should feel calm and editable.
Use:
* White surfaces.
* Dark text.
* Simple cards.
* Clear controls.
* Minimal red.
---
# 80. Cognitive Layer Visual Language
Cognitive-layer components should feel analytical.
Use:
* Dot matrices.
* Trends.
* Circular instruments.
* Numerical metrics.
* Technical labels.
---
# 81. System Layer Visual Language
System-layer components should feel technical.
Use:
* Dark surfaces.
* Monospace text.
* Event identifiers.
* Compact status information.
* Dense instrumentation.
---
# 82. Example AURELIAN Dashboard
```text
┌─────────────────────────────────────────────────────┐
│ AURELIAN                                      11:03 │
│ COGNITIVE OPERATING SYSTEM                          │
├─────────────────────────────────────────────────────┤
│                                                     │
│ ┌─────────────────────┐ ┌─────────────────────────┐ │
│ │                     │ │                         │ │
│ │        78           │ │        06:20            │ │
│ │       AGENCY        │ │        FOCUS            │ │
│ │                     │ │        ACTIVE           │ │
│ │      ↑ 6%           │ │   ● ● ● ● ● ●           │ │
│ └─────────────────────┘ └─────────────────────────┘ │
│                                                     │
│ ┌─────────────────────────────────────────────────┐ │
│ │ COGNITIVE TRAJECTORY                            │ │
│ │                                                 │ │
│ │ ● ● ● ● ● ● ● ● ● ● ● ●                       │ │
│ │ ● ● ● ● ● ● ● ● ● ●                           │ │
│ │ ● ● ● ● ● ● ● ●                               │ │
│ │ ● ● ● ● ● ●                                   │ │
│ │                                                 │ │
│ │  MON    TUE    WED    THU    FRI    SAT    SUN │ │
│ └─────────────────────────────────────────────────┘ │
│                                                     │
│ ┌──────────────────┐ ┌────────────────────────────┐ │
│ │ COMMITMENTS      │ │ INTERVENTION               │ │
│ │                  │ │                            │ │
│ │ 03 ACTIVE        │ │ Active commitments are    │ │
│ │                  │ │ above your recent range.  │ │
│ │ 01 Research      │ │                            │ │
│ │ 02 CAT practice  │ │ [ REVIEW ]                │ │
│ │ 03 Architecture  │ │                            │ │
│ └──────────────────┘ └────────────────────────────┘ │
│                                                     │
│ ┌─────────────────────────────────────────────────┐ │
│ │ SYSTEM EVENTS                            ● LIVE │ │
│ │                                                 │ │
│ │ 11:03  COMMITMENT.CREATED                       │ │
│ │ 10:48  FOCUS.COMPLETED                          │ │
│ │ 10:21  DECISION.REVIEWED                        │ │
│ └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```
---
# 83. Desktop Command Center
AURELIAN's desktop interface may use a denser composition.
Example:
```text
┌────────────────────────────────────────────────────────────┐
│ AURELIAN                                  SEARCH     11:03 │
├──────────┬─────────────────────────────────────────────────┤
│          │                                                 │
│ HOME     │   AGENCY                  FOCUS                 │
│          │                                                 │
│ COGNITION│   ┌───────────┐         ┌─────────────┐        │
│          │   │    78     │         │    06:20    │        │
│ EXECUTION│   │  ↑ 6%     │         │    ACTIVE   │        │
│          │   └───────────┘         └─────────────┘        │
│ DECISIONS│                                                 │
│          │   COGNITIVE TRAJECTORY                         │
│ REFLECT  │   ┌─────────────────────────────────────────┐  │
│          │   │ ● ● ● ● ● ● ● ● ● ● ● ●               │  │
│ SYSTEM   │   │ ● ● ● ● ● ● ● ● ● ●                   │  │
│          │   │ ● ● ● ● ● ● ● ●                       │  │
│          │   └─────────────────────────────────────────┘  │
│          │                                                 │
│          │   COMMITMENTS        INTERVENTIONS             │
│          │   ┌──────────────┐   ┌──────────────────────┐ │
│          │   │ 03 ACTIVE    │   │ REVIEW REQUIRED      │ │
│          │   └──────────────┘   └──────────────────────┘ │
│          │                                                 │
│          │   SYSTEM                                       │
│          │   ┌─────────────────────────────────────────┐  │
│          │   │ ● KERNEL ACTIVE                        │  │
│          │   └─────────────────────────────────────────┘  │
└──────────┴─────────────────────────────────────────────────┘
```
---
# 84. Mobile Command Surface
The mobile interface must prioritize:
```text
Agency
Current focus
Interventions
Commitments
Events
```
Navigation should remain minimal.
Recommended bottom navigation:
```text
HOME     THINK     ACT     SYSTEM
```
A command button may sit above the navigation.
---
# 85. Interaction Philosophy
AURELIAN should follow:
```text
Observe
Understand
Decide
Act
Reflect
Adapt
```
The interface should support this loop.
---
# 86. Observe
Show:
* Current state.
* Events.
* Metrics.
* Trends.
---
# 87. Understand
Show:
* Context.
* Analysis.
* Evidence.
* Patterns.
---
# 88. Decide
Show:
* Options.
* Trade-offs.
* Confidence.
* User decision.
---
# 89. Act
Show:
* Commitments.
* Tasks.
* Focus.
* Actions.
---
# 90. Reflect
Show:
* Outcomes.
* Patterns.
* Notes.
* Retrospectives.
---
# 91. Adapt
Show:
* Updated Agency Score.
* Changed patterns.
* System recommendations.
* New commitments.
This loop should become the underlying interaction philosophy of AURELIAN.
---
# 92. Design Token Implementation
Tokens should be implemented centrally.
Recommended structure:
```text
tokens/
  color.ts
  typography.ts
  spacing.ts
  radius.ts
  shadow.ts
  motion.ts
  breakpoint.ts
  icon.ts
```
Semantic component tokens should reference primitive tokens.
Example:
```text
button.primary.background
    → color.black
button.primary.text
    → color.white
button.danger.background
    → color.red
```
Components must not directly depend on arbitrary hex values.
---
# 93. CSS Variable Architecture
Recommended:
```css
:root {
  --color-bg: #e8eaed;
  --color-surface: #ffffff;
  --color-surface-dark: #111111;
  --color-text: #111111;
  --color-text-muted: #777777;
  --color-accent: #e52525;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-7: 32px;
  --space-8: 40px;
  --space-9: 48px;
  --space-10: 64px;
  --radius-sm: 10px;
  --radius-md: 16px;
  --radius-lg: 24px;
  --radius-pill: 999px;
}
```
Components must consume semantic variables.
---
# 94. Component Naming
Components should use clear names.
Recommended:
```text
AgencyInstrument
FocusInstrument
CommitmentCard
DecisionCard
InterventionCard
EventStream
KernelStatus
CognitiveTrajectory
SystemStatus
CommandPalette
MetricCard
DotMatrix
SystemBadge
```
Avoid generic names such as:
```text
Box
Thing
Widget
Card1
Panel2
Container
```
---
# 95. Component Composition
Components should remain composable.
Example:
```text
Dashboard
 ├── AgencyInstrument
 ├── FocusInstrument
 ├── CognitiveTrajectory
 ├── CommitmentList
 │    └── CommitmentCard
 ├── InterventionList
 │    └── InterventionCard
 └── EventStream
      └── EventRow
```
This should align with AURELIAN's architecture.
---
# 96. Data Integrity Rules
The visual system must never imply data that does not exist.
The UI must distinguish:
```text
KNOWN
ESTIMATED
INFERRED
RECOMMENDED
UNKNOWN
```
Example:
```text
AGENCY
78
MEASURED
```
versus:
```text
FOCUS RISK
HIGH
INFERRED
```
This distinction is essential for trust.
---
# 97. Confidence Display
When the system produces uncertain information:
```text
CONFIDENCE
72%
```
The UI should allow inspection of what produced that confidence where appropriate.
Avoid:
```text
CERTAIN
PERFECT
OPTIMAL
```
unless the underlying system genuinely supports those claims.
---
# 98. Privacy-Oriented UI
AURELIAN may process highly personal cognitive information.
The interface must make data ownership understandable.
Potential system module:
```text
DATA
LOCAL
SYNCED
PRIVATE
Last sync
11:02
```
Sensitive information must not appear in unnecessary notifications.
The UI should avoid exposing private content through previews where inappropriate.
---
# 99. Destructive Actions
Destructive actions must require clear intent.
Examples:
```text
DELETE DECISION
DELETE NOTE
CLEAR MEMORY
RESET SYSTEM
```
For high-impact actions, confirmation should explain consequences.
Example:
```text
RESET SYSTEM?
This will remove locally stored
AURELIAN configuration.
[ CANCEL ]     [ RESET ]
```
The destructive action may use red.
---
# 100. System Feedback
Feedback must be immediate and concise.
Success:
```text
COMMITMENT CREATED
```
Failure:
```text
COMMITMENT COULD NOT BE CREATED
```
Processing:
```text
PROCESSING
```
Avoid unnecessary celebratory animations.
---
# 101. Accessibility and Motion
The system must support:
```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms;
    transition-duration: 0.01ms;
    scroll-behavior: auto;
  }
}
```
Motion must never be required to understand a state.
---
# 102. Performance
The interface should remain lightweight.
Avoid:
* Excessive blur.
* Heavy animated backgrounds.
* Large video backgrounds.
* Unnecessary 3D rendering.
* Continuous canvas animation.
* Large decorative image assets.
Dot matrices should be implemented efficiently.
Static visualizations should not constantly re-render.
---
# 103. Performance Acceptance Criteria
The interface should:
```text
[ ] Avoid layout shift during loading.
[ ] Avoid unnecessary component re-renders.
[ ] Lazy-load non-critical modules.
[ ] Render charts only when required.
[ ] Avoid continuous animation when idle.
[ ] Preserve interaction responsiveness.
```
---
# 104. Visual Hierarchy
Each screen should have:
```text
1 primary instrument
2 to 4 secondary instruments
supporting information
optional system detail
```
Do not give every component equal visual weight.
The interface must clearly communicate what matters first.
---
# 105. Primary Information
Primary information should use:
* Larger typography.
* Stronger contrast.
* Greater surface area.
* Simpler presentation.
---
# 106. Secondary Information
Secondary information should use:
* Smaller typography.
* Muted color.
* Compact placement.
---
# 107. Metadata
Metadata should remain quiet.
Example:
```text
21 AUG 2026
11:03
SYSTEM
```
Metadata must not compete with primary information.
---
# 108. Red Usage Ratio
AURELIAN should generally maintain a low red surface ratio.
As a starting guideline:
```text
Black / white / gray: approximately 85 to 95%
Red: approximately 5 to 15%
```
The exact ratio may vary by screen.
System-heavy screens may use slightly more red.
Content-heavy screens should use less.
---
# 109. Screen-Specific Red Meaning
## Home
Red means:
* Intervention.
* Active focus.
* Important change.
## Cognition
Red means:
* Deviation.
* Attention.
* Significant trend.
## Execution
Red means:
* Blocker.
* Overload.
* Intervention.
## Decisions
Red means:
* Decision requiring action.
* Critical uncertainty.
## System
Red means:
* Failure.
* Critical system state.
---
# 110. AURELIAN Dot Logo Language
The AURELIAN visual identity may use a dot-based mark.
The mark should consist of:
* Small circular units.
* Symmetry or controlled asymmetry.
* Technical geometry.
* Minimal construction.
The mark may appear:
* On the loading screen.
* In the command interface.
* As an empty-state symbol.
* Inside circular system instruments.
* As a favicon.
It should remain simple enough to reproduce at small sizes.
---
# 111. Loading Screen
Recommended:
```text
          ●
       ● ● ●
     ● ● ● ● ●
       ● ● ●
          ●
       AURELIAN
COGNITIVE OPERATING SYSTEM
● INITIALIZING
```
The logo may animate subtly.
Reduced-motion mode must display a static version.
---
# 112. System Boot Screen
An optional advanced interface:
```text
AURELIAN OS
KERNEL........................ ACTIVE
MEMORY........................ ACTIVE
EVENT BUS..................... ACTIVE
AGENCY ENGINE................. ACTIVE
REFLECTION ENGINE............. ACTIVE
SYSTEM READY
11:03:42
```
This screen should be optional.
Normal users should not be forced through a technical boot sequence.
---
# 113. Empty System State
```text
AURELIAN
SYSTEM READY
No cognitive activity has been recorded
for this period.
[ CAPTURE EVENT ]
```
The system should feel ready rather than broken.
---
# 114. Design Consistency Rule
A component must look like it belongs to AURELIAN even when removed from its original page.
The visual language must remain recognizable through:
* Typography.
* Geometry.
* Spacing.
* Dot language.
* Color.
* Surface treatment.
* Information hierarchy.
---
# 115. Design Review Questions
Before approving a screen, ask:
```text
Does this look like an operating system?
Does the screen communicate cognitive state?
Is the primary information obvious?
Is red being used semantically?
Are the cards actually meaningful instruments?
Could the same screen exist in any generic SaaS product?
Does the typography communicate technical precision?
Is the interface calm?
Is the user's agency preserved?
Can every interaction be completed with keyboard?
Does the design work without color?
Does the design remain understandable on mobile?
```
If the screen could easily be mistaken for a generic SaaS dashboard, redesign it.
---
# 116. Implementation Priorities
The first implementation should prioritize:
1. Design tokens.
2. Global typography.
3. Surface system.
4. Navigation.
5. Card system.
6. Agency Instrument.
7. Dot Matrix.
8. Focus Instrument.
9. Event Stream.
10. Commitment Card.
11. Intervention Card.
12. Decision Card.
13. Kernel Status.
14. Command Interface.
15. Responsive system.
16. Accessibility system.
Do not begin by building every page.
Build the design primitives first.
---
# 117. Vertical Slice Strategy
AURELIAN should initially implement one complete vertical slice.
Recommended slice:
```text
Home
  ↓
Agency Instrument
  ↓
Cognitive Trajectory
  ↓
Commitment
  ↓
System Event
  ↓
Intervention
  ↓
User Decision
  ↓
Updated Agency State
```
This proves the visual language and the underlying system architecture simultaneously.
---
# 118. Design System Completion Criteria
The design system is implementation-ready when:
```text
[ ] All core colors are tokenized.
[ ] All typography is tokenized.
[ ] All spacing is tokenized.
[ ] All radii are tokenized.
[ ] Motion is tokenized.
[ ] Components have documented states.
[ ] Components have responsive rules.
[ ] Keyboard interaction is documented.
[ ] Touch interaction is documented.
[ ] Accessibility criteria are testable.
[ ] Empty states exist.
[ ] Loading states exist.
[ ] Error states exist.
[ ] AI states are distinguishable.
[ ] User agency is preserved.
[ ] Red usage is semantically defined.
[ ] Dot matrix behavior is defined.
[ ] Mobile behavior is defined.
```
---
# 119. Design Anti-Pattern Checklist
The implementation must reject:
```text
[ ] Generic blue SaaS UI
[ ] Excessive gradients
[ ] Glassmorphism
[ ] Neon glow
[ ] Excessive red
[ ] Excessive shadows
[ ] Random card sizes
[ ] Random border radii
[ ] Uncontrolled typography
[ ] Decorative charts
[ ] AI chatbot as primary UI
[ ] Unexplained AI recommendations
[ ] False precision
[ ] Color-only states
[ ] Hidden keyboard focus
[ ] Tiny touch targets
[ ] Unlabeled inputs
[ ] Infinite notifications
[ ] Excessive animation
[ ] Unnecessary technical jargon
```
---
# 120. QA Checklist
## Visual
```text
[ ] Correct background token.
[ ] Correct surface hierarchy.
[ ] Correct typography.
[ ] Correct spacing.
[ ] Correct radius.
[ ] Correct icon size.
[ ] Correct red usage.
[ ] Correct dot matrix implementation.
[ ] No arbitrary visual exceptions.
```
## Interaction
```text
[ ] Hover works.
[ ] Focus-visible works.
[ ] Active state works.
[ ] Disabled state works.
[ ] Loading state works.
[ ] Error state works.
[ ] Keyboard interaction works.
[ ] Touch interaction works.
```
## Responsive
```text
[ ] Desktop tested.
[ ] Tablet tested.
[ ] Mobile tested.
[ ] No horizontal overflow unless intentional.
[ ] No clipped content.
[ ] No unexpected layout shifts.
[ ] Navigation remains usable.
```
## Accessibility
```text
[ ] WCAG 2.2 AA contrast verified.
[ ] Keyboard navigation verified.
[ ] Focus indicators verified.
[ ] Screen reader labels verified.
[ ] Form labels verified.
[ ] Error announcements verified.
[ ] Color-independent state verified.
[ ] Reduced-motion behavior verified.
[ ] Touch targets verified.
```
## Data
```text
[ ] Metric source verified.
[ ] No false precision.
[ ] Unknown state handled.
[ ] Empty state handled.
[ ] Loading state handled.
[ ] Error state handled.
[ ] AI uncertainty represented.
[ ] User decision distinguished from system recommendation.
```
---
# 121. Final Design Principles
AURELIAN OS must follow these principles.
## 01. System over decoration
Every element must communicate something.
## 02. Agency over automation
The system assists the user.
The system does not replace the user.
## 03. Information over ornament
Visual beauty must emerge from structure.
## 04. Red means something
Red must remain meaningful.
## 05. Dots represent cognition
The dot language should become a recognizable AURELIAN signature.
## 06. Numbers should feel important
Metrics should use strong numerical typography.
## 07. Circles represent state
Circular instruments should communicate continuous or state-based information.
## 08. Cards represent instruments
A card must represent a coherent concept.
## 09. AI must remain inspectable
Recommendations must not appear as unquestionable truth.
## 10. The interface must remain calm
The system should not compete with the user's attention.
## 11. Consistency beats novelty
Teams must prefer existing tokens and components over local exceptions.
## 12. Accessibility is structural
Accessibility must exist in the component architecture, not as a final QA step.
## 13. The OS must feel alive without being noisy
System activity should be visible through subtle state changes, events, dots, metrics, and transitions.
## 14. The user must understand what the system is doing
The system must expose meaningful state.
## 15. AURELIAN must feel like AURELIAN
The Nothing-inspired visual language is the starting point.
The cognitive operating system architecture is the identity.
---
# 122. Quality Gates
Every non-negotiable rule **must** use "must".
Every recommendation **should** use "should".
Every component **must** define applicable interaction states.
Every interactive component **must** support keyboard interaction.
Every interactive component **must** expose an accessible name.
Every accessibility rule **must** be testable in implementation.
Every semantic state **must** remain understandable without color.
Every metric **must** have a defined data source.
Every AI recommendation **must** distinguish system interpretation from user decision.
Every destructive action **must** require appropriate confirmation.
Every screen **must** preserve the AURELIAN visual grammar.
Teams **should** prefer system consistency over local visual exceptions.
Teams **should** use existing tokens before introducing new ones.
Teams **should** prioritize information hierarchy over decoration.
Teams **should** use red sparingly.
Teams **should** use dot-based visualization where it improves information comprehension.
Teams **should** preserve the modular instrument-based composition across responsive breakpoints.
---
# 123. AURELIAN Design North Star
The final interface should create the following impression:
```text
I am looking at a system.
The system understands my current state.
It shows me what matters.
It does not overwhelm me.
It can detect patterns.
It can explain those patterns.
It can recommend actions.
I remain in control.
The interface makes cognition measurable.
The interface makes action visible.
The interface makes reflection part of the operating loop.
```
AURELIAN OS should ultimately feel like a **precision cognitive instrument**.
It should combine the visual discipline of a monochrome technical interface with an information architecture built around human agency.
The design must remain minimal.
The underlying system can remain deep.
The interface should expose that depth progressively rather than displaying everything at once.
The final result should be unmistakably AURELIAN.
