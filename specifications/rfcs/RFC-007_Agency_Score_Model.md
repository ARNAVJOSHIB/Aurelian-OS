# RFC-007: Agency Score Model and Calibration

**Status:** Approved
**Version:** 1.0
**RFC ID:** RFC-007
**Governed by:** MSS v1.0 (§5, §14 INV-008), RFC-002 (§17 ARB Note), ADR-003, SDD-002

---

## 1. Purpose & Vision

Formalizes the mathematical distinction and calibration methodology between **Agency State** (the primary multidimensional model optimized by the platform) and **Agency Score** (the derived, purely observational scalar metric exposed to the user), closing the specification gap noted in `RFC-002 §17`.

---

## 2. Anti-Goodhart Invariant (`RFC-002 §17`, `INV-008`)

> *"When a measure becomes a target, it ceases to be a good measure."*

* **Primary Representation (`AgencyState`):** Five orthogonal capacity dimensions $D = (d_{\text{clarity}}, d_{\text{execution}}, d_{\text{attention}}, d_{\text{learning}}, d_{\text{autonomy}}) \in [0, 1]^5$.
* **Derived Metric (`AgencyScore`):** Strictly computed as a deterministic projection $S(D) \in [0, 100]$.
* **Prohibitions:**
  * No engine or command may accept a target score or directly increment/decrement `AgencyScore`.
  * Rejecting an advisory recommendation (`InterventionRejected`) never applies a negative adjustment to $D$ or $S$.
  * Missing evidence reduces **Confidence** $C$, never inflating $S$ artificially.

---

## 3. Mathematical Model

### 3.1 Dimension Capacity Estimation
For each dimension $i \in \{1..5\}$, let chronological evidence items (observations and completed intervention outcomes) be ordered $(e_1, \dots, e_n)$ where each item carries signed intensity $s_k \in [-1, 1]$ and base multiplier $m_k$ ($1.0$ for observations, $2.0$ for deliberate completed intervention outcomes).

Recency weighting uses exponential sequence decay ($\lambda = 0.85$, floor $0.10$):
$$w_k = \max(0.10,\; 0.85^{n - k}) \cdot m_k$$

Bayesian-shrinkage mean around the neutral baseline ($0.5$) with prior strength $P = 1.5$:
$$\mu_i = \frac{\sum_{k=1}^{n} w_k \cdot s_k}{P + \sum_{k=1}^{n} w_k}, \qquad d_i = \operatorname{clamp}(0.5 + 0.5 \cdot \mu_i,\; 0.05,\; 0.98)$$

When $n = 0$, $d_i = 0.50$ exactly.

### 3.2 Composite Score Projection & Balance Calibration
Base weighted mean uses canonical capability weights $W = (0.22, 0.24, 0.22, 0.16, 0.16)$:
$$\bar{D}_W = \sum_{i=1}^{5} W_i \cdot d_i$$

To avoid masking a severe bottleneck behind inflated secondary dimensions, the calibrated model applies a bounded **imbalance penalty** $\phi(D)$ proportional to the shortfall below the constraint threshold ($\tau = 0.45$):
$$\phi(D) = 0.25 \cdot \max_{i} \max(0,\; \tau - d_i)$$
$$\text{AgencyScore}(D) = \operatorname{round}\!\big(100 \cdot \operatorname{clamp}(\bar{D}_W - \phi(D),\; 0,\; 1)\big)$$

*Notice:* When all dimensions sit comfortably above $0.45$, $\phi(D) = 0$ and the score matches the pure weighted mean. When any critical cognitive dimension collapses (e.g., severe attention burnout $d_{\text{attention}} = 0.15$), $\phi(D) = 0.075$ prevents the composite score from falsely reading high.

### 3.3 Honest Confidence Calibration (`RFC-002 §16`)
Let $c_{\text{cov}} = \frac{|\text{covered dimensions}|}{5}$ and $c_{\text{vol}} = \min\!\left(1, \frac{\text{evidence count}}{10}\right)$:
$$C = \operatorname{round}_2\!\big(\operatorname{clamp}(0.15 + 0.50 \cdot c_{\text{cov}} + 0.35 \cdot c_{\text{vol}},\; 0.15,\; 0.98)\big)$$

### 3.4 Multi-Signal Calibration Inputs (Alpha 0.5 Cross-Engine Signals)
While `AgencyEngine` remains decoupled from sibling engines (`ARCH-000 §8`), the Interaction Layer or authorized observation emitters can register domain-derived observations from:
* **Mission Engine:** Task/Project outcome conversion → `execution` observations.
* **Attention Engine:** Focus block completion / overload interruptions → `attention` observations.
* **Decision Engine:** Decision rationale/review quality → `clarity` / `autonomy` observations.
* **Reflection Engine:** Structured lesson extraction → `learning` observations.

---

## 4. Validation & Calibration Guarantees

* Monotonicity: Adding strictly positive evidence in dimension $i$ with constant other dimensions never decreases $d_i$ or $\text{AgencyScore}$.
* Boundedness: $d_i \in [0.05, 0.98]$, $S \in [0, 100]$, $C \in [0.15, 0.98]$ for arbitrary observation streams.
* Determinism: Replay of identical `(timestamp, id)`-ordered evidence produces bitwise-identical scores and confidence.
