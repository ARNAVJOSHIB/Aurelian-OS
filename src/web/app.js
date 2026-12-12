// src/web/app.js
//
// Thin multi-view SPA presentation client (ADR-004, ADR-006, SDD-004 §4).
// Renders live Kernel, Agency, Mission, Decision, Attention, Context, Reflection,
// and Knowledge Graph state without local domain logic or external frameworks.

const DIMENSIONS = ['clarity', 'execution', 'attention', 'learning', 'autonomy'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const THEME_KEY = 'aurelian.theme';

const state = {
    snapshot: null,
    activeView: 'home',
    eventFilter: ''
};

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
}

function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
    }
    return node;
}

function formatClock(date = new Date()) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function updateClocks() {
    const text = formatClock();
    const header = document.getElementById('header-clock');
    const main = document.getElementById('clock-instrument');
    if (header) header.textContent = text;
    if (main && !state.snapshot?.attention?.focusState?.isFocused) {
        main.textContent = text;
    }
}

function applySavedTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'parchment';
    const select = document.getElementById('theme-select');
    if (select) select.value = saved === 'high-contrast' ? 'high-contrast' : 'parchment';
    if (saved === 'high-contrast') {
        document.documentElement.setAttribute('data-theme', 'high-contrast');
    } else {
        document.documentElement.removeAttribute('data-theme');
    }
}

async function apiJson(url, options) {
    const res = await fetch(url, options);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
}

async function refreshSnapshot() {
    state.snapshot = await apiJson('/api/snapshot');
    render();
}

async function dispatchIntent(type, payload) {
    const feedback = document.getElementById('intent-feedback');
    try {
        const res = await apiJson('/api/intent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, payload })
        });
        if (feedback) feedback.textContent = `${type} executed.`;
        await refreshSnapshot();
        return res;
    } catch (err) {
        if (feedback) feedback.textContent = err instanceof Error ? err.message : String(err);
        throw err;
    }
}

function switchView(view) {
    state.activeView = view;
    if (window.location.hash !== `#${view}`) {
        history.replaceState(null, '', `#${view}`);
    }
    document.querySelectorAll('#primary-nav .nav-item, nav .nav-item[data-view]').forEach(link => {
        const active = link.getAttribute('data-view') === view;
        link.classList.toggle('active', active);
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    document.querySelectorAll('.view-pane').forEach(pane => {
        const views = (pane.getAttribute('data-views') || '').split(' ');
        pane.classList.toggle('is-hidden', !views.includes(view));
    });
}

function renderRadarSvg(dimensions) {
    const svg = document.getElementById('agency-radar-svg');
    if (!svg) return;
    svg.replaceChildren();

    const cx = 120;
    const cy = 112;
    const maxR = 72;

    for (const ring of [0.33, 0.66, 1.0]) {
        const pts = DIMENSIONS.map((_, idx) => {
            const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / DIMENSIONS.length;
            return `${cx + maxR * ring * Math.cos(angle)},${cy + maxR * ring * Math.sin(angle)}`;
        }).join(' ');
        svg.append(
            svgEl('polygon', {
                points: pts,
                fill: 'none',
                stroke: 'var(--color-border-default)',
                'stroke-width': 1
            })
        );
    }

    const polyPoints = [];
    DIMENSIONS.forEach((dim, idx) => {
        const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / DIMENSIONS.length;
        const val = Number(dimensions[dim] ?? 0.5);
        const px = cx + maxR * val * Math.cos(angle);
        const py = cy + maxR * val * Math.sin(angle);
        polyPoints.push(`${px},${py}`);

        const lx = cx + (maxR + 20) * Math.cos(angle);
        const ly = cy + (maxR + 18) * Math.sin(angle);
        svg.append(
            svgEl('line', {
                x1: cx,
                y1: cy,
                x2: cx + maxR * Math.cos(angle),
                y2: cy + maxR * Math.sin(angle),
                stroke: 'var(--color-border-default)',
                'stroke-width': 1
            })
        );
        const label = svgEl('text', {
            x: lx,
            y: ly + 3,
            'text-anchor': 'middle',
            fill: 'var(--color-text-secondary)',
            'font-family': 'var(--font-family-mono)',
            'font-size': '8'
        });
        label.textContent = dim.slice(0, 4).toUpperCase();
        svg.append(label);
    });

    svg.append(
        svgEl('polygon', {
            points: polyPoints.join(' '),
            fill: 'rgba(212, 106, 0, 0.22)',
            stroke: 'var(--clockwork-orange)',
            'stroke-width': 2
        })
    );
}

function renderTrajectorySvg(points) {
    const svg = document.getElementById('trajectory-svg');
    if (!svg) return;
    svg.replaceChildren();

    svg.append(
        svgEl('line', {
            x1: 12,
            y1: 48,
            x2: 548,
            y2: 48,
            stroke: 'var(--color-border-default)',
            'stroke-dasharray': '4 4'
        })
    );

    if (points.length === 0) return;
    const recent = points.slice(-24);
    const coords = recent.map((p, i) => {
        const x = recent.length === 1 ? 280 : 16 + (i / (recent.length - 1)) * 528;
        const y = 84 - (Math.min(100, Math.max(0, p.score)) / 100) * 72;
        return { x, y, score: p.score };
    });

    if (coords.length > 1) {
        svg.append(
            svgEl('polyline', {
                points: coords.map(c => `${c.x},${c.y}`).join(' '),
                fill: 'none',
                stroke: 'var(--color-text-primary)',
                'stroke-width': 2
            })
        );
    }

    for (const c of coords) {
        svg.append(
            svgEl('circle', {
                cx: c.x,
                cy: c.y,
                r: 3.5,
                fill: c.score < 45 ? 'var(--color-red)' : 'var(--color-text-primary)'
            })
        );
    }
}

function renderKnowledgeGraphSvg(nodes, edges) {
    const svg = document.getElementById('knowledge-graph-svg');
    if (!svg) return;
    svg.replaceChildren();
    if (nodes.length === 0) return;

    const coords = new Map();
    const cx = 360;
    const cy = 130;
    const rx = 250;
    const ry = 88;
    nodes.forEach((n, idx) => {
        const angle = (idx * 2 * Math.PI) / nodes.length - Math.PI / 2;
        coords.set(n.id, {
            x: nodes.length === 1 ? cx : cx + rx * Math.cos(angle),
            y: nodes.length === 1 ? cy : cy + ry * Math.sin(angle)
        });
    });

    for (const edge of edges) {
        const a = coords.get(edge.fromId);
        const b = coords.get(edge.toId);
        if (!a || !b) continue;
        svg.append(
            svgEl('line', {
                x1: a.x,
                y1: a.y,
                x2: b.x,
                y2: b.y,
                stroke: edge.relation === 'contradicts' ? 'var(--color-red)' : 'var(--color-border-strong)',
                'stroke-width': 1.5
            })
        );
        const lbl = svgEl('text', {
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2 - 4,
            'text-anchor': 'middle',
            fill: 'var(--color-text-muted)',
            'font-family': 'var(--font-family-mono)',
            'font-size': '8'
        });
        lbl.textContent = edge.relation;
        svg.append(lbl);
    }

    for (const n of nodes) {
        const pos = coords.get(n.id);
        if (!pos) continue;
        svg.append(
            svgEl('circle', {
                cx: pos.x,
                cy: pos.y,
                r: 14,
                fill: 'var(--color-surface-system)',
                stroke: 'var(--color-red)',
                'stroke-width': 1.5
            })
        );
        const txt = svgEl('text', {
            x: pos.x,
            y: pos.y + 26,
            'text-anchor': 'middle',
            fill: 'var(--color-text-primary)',
            'font-family': 'var(--font-family-mono)',
            'font-size': '9'
        });
        txt.textContent = n.title.slice(0, 22);
        svg.append(txt);
    }
}

function render() {
    const snap = state.snapshot;
    if (!snap) return;

    const agencyState = snap.agency.state || {};
    const score = snap.agency.score || {};
    const trend = snap.agency.trend || {};
    const constraints = snap.agency.constraints?.constraints || [];
    const interventions = snap.agency.interventions?.interventions || [];
    const confidence = snap.agency.confidence || {};
    const health = snap.kernel.health || {};
    const metrics = snap.kernel.metrics || {};
    const focusState = snap.attention?.focusState || {};
    const context = snap.context || {};

    // Header mode pill & mechanical gear cadence
    const modeName = String(context.operatingMode || 'Normal');
    document.getElementById('operating-mode-pill').textContent = `MODE: ${modeName.toUpperCase()}`;
    const gearDur =
        modeName === 'Deep Work' || modeName === 'Focus Mode'
            ? '32s'
            : modeName === 'Reflection' || modeName === 'Learning'
              ? '12s'
              : '20s';
    document.documentElement.style.setProperty('--gear-animation-duration', gearDur);
    const modeSelect = document.getElementById('mode-select');
    if (modeSelect && context.operatingMode) modeSelect.value = context.operatingMode;

    // Agency Score Instrument
    document.getElementById('agency-score-value').textContent = String(score.score ?? 50);
    document.getElementById('agency-state-badge').textContent = String(agencyState.status || 'baseline').toUpperCase();
    const delta = Number(trend.delta ?? 0);
    document.getElementById('agency-trend-delta').textContent =
        trend.trend === 'insufficient_data'
            ? 'NO TREND YET'
            : delta > 0
              ? `↑ +${delta} PTS`
              : delta < 0
                ? `↓ ${delta} PTS`
                : '→ STABLE (0)';

    // Focus Instrument
    const focusBtn = document.getElementById('quick-focus-btn');
    const focusBadge = document.getElementById('focus-state-badge');
    if (focusState.isFocused && focusState.activeSession) {
        const mins = Math.max(0, Math.floor((Date.now() - focusState.activeSession.startedAt) / 60000));
        focusBadge.textContent = 'FOCUS ACTIVE';
        document.getElementById('clock-instrument').textContent = `${String(mins).padStart(2, '0')}m`;
        focusBtn.textContent = 'COMPLETE FOCUS';
    } else {
        focusBadge.textContent = 'LOCAL TIME';
        document.getElementById('clock-instrument').textContent = formatClock();
        focusBtn.textContent = 'START FOCUS';
    }
    document.getElementById('confidence-readout').textContent = `${Math.round(Number(confidence.confidence ?? 0.15) * 100)}% CONFIDENCE`;

    // Cognition Matrix & Radar
    const matrix = document.getElementById('cognition-matrix');
    matrix.replaceChildren();
    const dims = agencyState.dimensions || {};
    for (const dim of DIMENSIONS) {
        const val = Number(dims[dim] ?? 0.5);
        const pct = Math.round(val * 100);
        const activeDots = Math.max(1, Math.min(10, Math.round(val * 10)));
        const row = el('div', 'dimension-row');
        row.append(el('span', 'text-secondary', dim));
        const dots = el('div', 'dot-matrix-row');
        for (let i = 0; i < 10; i++) {
            dots.append(el('div', i < activeDots ? (val < 0.45 ? 'dot important' : 'dot active') : 'dot'));
        }
        row.append(dots, el('span', 'text-right', `${pct}%`));
        matrix.append(row);
    }
    renderRadarSvg(dims);

    const covered = (confidence.coveredDimensions || []).length;
    document.getElementById('covered-dims-count').textContent = `${covered}/5`;
    const notes = confidence.uncertaintyNotes || [];
    document.getElementById('uncertainty-summary').textContent =
        notes.length > 0 ? notes[0] : 'Evidence balanced across all five Agency dimensions.';

    // Constraints & Tasks
    document.getElementById('obs-count-pill').textContent = `${agencyState.observationCount ?? 0} OBS`;
    document.getElementById('constraints-count').textContent = String(constraints.length).padStart(2, '0');
    document.getElementById('constraints-summary').textContent =
        constraints.length > 0
            ? constraints.map(c => `${c.title} (${c.severity.toUpperCase()})`).join(' · ')
            : 'No active constraints detected.';
    const activeTasks = snap.missions?.activeCommitments?.tasks || [];
    document.getElementById('active-commitments-pill').textContent = `${activeTasks.length} ACTIVE TASKS`;

    // Interventions
    const intCard = document.getElementById('intervention-card');
    const intContainer = document.getElementById('interventions-container');
    intContainer.replaceChildren();
    const openInterventions = interventions.filter(i => i.status === 'recommended' || i.status === 'accepted');
    intCard.classList.toggle('card-intervention', openInterventions.some(i => i.status === 'recommended'));
    document.getElementById('intervention-status-pill').textContent = `${openInterventions.length} ACTIVE`;

    if (interventions.length === 0) {
        intContainer.append(el('div', 'font-mono text-xs text-secondary', 'No interventions recommended yet.'));
    } else {
        for (const item of interventions.slice(0, 6)) {
            const box = el('div', 'flex-col gap-3');
            box.style.borderTop = '1px solid rgba(128,128,128,0.22)';
            box.style.paddingTop = 'var(--space-4)';
            const header = el('div', 'flex justify-between items-center gap-3');
            header.append(el('div', 'font-mono text-sm font-bold uppercase', item.title));
            header.append(el('span', 'pill-tag', `${item.targetDimension} · ${item.status}`));
            box.append(header, el('p', 'text-sm', item.rationale));
            box.append(el('div', 'font-mono text-xxs', `TRACEABLE EVIDENCE: ${item.evidenceIds.length} OBSERVATION(S)`));

            if (Array.isArray(item.alternatives) && (item.status === 'recommended' || item.status === 'accepted')) {
                const altGrid = el('div', 'flex-col gap-2');
                for (const alt of item.alternatives) {
                    const altCard = el('div', 'alternative-item');
                    altCard.append(el('div', 'font-mono text-xs font-medium uppercase mb-1', alt.title));
                    altCard.append(el('div', 'text-xs mb-1', alt.description));
                    altCard.append(el('div', 'font-mono text-xxs', `Tradeoff: ${alt.tradeoff}`));
                    altGrid.append(altCard);
                }
                box.append(altGrid);
            }

            if (item.status === 'recommended') {
                const actions = el('div', 'flex gap-2');
                const acceptBtn = el('button', 'btn btn-secondary text-xs', 'ACCEPT');
                acceptBtn.type = 'button';
                acceptBtn.addEventListener('click', () =>
                    void dispatchIntent('EvaluateIntervention', { interventionId: item.id, decision: 'accept' })
                );
                const rejectBtn = el('button', 'btn btn-primary text-xs', 'REJECT');
                rejectBtn.type = 'button';
                rejectBtn.addEventListener('click', () =>
                    void dispatchIntent('EvaluateIntervention', { interventionId: item.id, decision: 'reject', note: 'User declined' })
                );
                actions.append(acceptBtn, rejectBtn);
                box.append(actions);
            } else if (item.status === 'accepted') {
                const actions = el('div', 'flex gap-2');
                const doneBtn = el('button', 'btn btn-primary text-xs', 'MARK COMPLETED (+OUTCOME)');
                doneBtn.type = 'button';
                doneBtn.addEventListener('click', () =>
                    void dispatchIntent('EvaluateIntervention', { interventionId: item.id, decision: 'complete', outcomeImpact: 0.65 })
                );
                actions.append(doneBtn);
                box.append(actions);
            }
            intContainer.append(box);
        }
    }

    // Trajectory
    const points = trend.points || [];
    renderTrajectorySvg(points);
    const trajDots = document.getElementById('trajectory-dots');
    trajDots.replaceChildren();
    document.getElementById('trajectory-trend-pill').textContent = String(trend.trend || 'insufficient_data').replace('_', ' ').toUpperCase();
    for (const p of points.slice(-24)) {
        trajDots.append(el('div', p.score < 45 ? 'dot important' : p.score >= 55 ? 'dot active' : 'dot'));
    }
    document.getElementById('trajectory-caption').textContent =
        points.length > 0
            ? `${points.length} assessment(s) · Latest score ${points[points.length - 1].score}`
            : 'Run assessments to build an observable Agency trajectory.';

    // Execution View (Missions)
    const hierarchy = snap.missions?.hierarchy?.hierarchy || [];
    document.getElementById('execution-summary-pill').textContent = `${hierarchy.length} MISSIONS`;
    const missionSelect = document.getElementById('project-mission-select');
    const projectSelect = document.getElementById('task-project-select');
    missionSelect.replaceChildren();
    projectSelect.replaceChildren();
    const hierarchyList = document.getElementById('missions-hierarchy-list');
    hierarchyList.replaceChildren();

    if (hierarchy.length === 0) {
        hierarchyList.append(el('div', 'font-mono text-xs text-secondary', 'No missions yet. Create a mission above.'));
    }
    for (const entry of hierarchy) {
        const mOpt = el('option', '', entry.mission.title);
        mOpt.value = entry.mission.id;
        missionSelect.append(mOpt);

        const mCard = el('div', 'alternative-item');
        const mTop = el('div', 'flex justify-between items-center mb-2');
        mTop.append(el('strong', 'font-mono text-sm', entry.mission.title));
        mTop.append(el('span', 'pill-tag', `${entry.mission.lifecycleStatus} · ${entry.mission.progress}%`));
        mCard.append(mTop, el('div', 'text-xs text-secondary mb-2', entry.mission.purpose));

        for (const pEntry of entry.projects) {
            const pOpt = el('option', '', `${entry.mission.title} / ${pEntry.project.title}`);
            pOpt.value = pEntry.project.id;
            projectSelect.append(pOpt);

            const pBox = el('div', 'mt-2');
            pBox.append(el('div', 'font-mono text-xs font-bold mb-1', `PROJECT: ${pEntry.project.title} (${pEntry.project.progress}%)`));
            for (const task of pEntry.tasks) {
                const tRow = el('div', 'flex justify-between items-center gap-2 mt-1');
                tRow.append(el('span', 'font-mono text-xs', `[${task.status.toUpperCase()}] ${task.title}`));
                const toggleBtn = el('button', 'btn btn-secondary text-xxs', task.status === 'completed' ? 'REOPEN' : 'COMPLETE');
                toggleBtn.type = 'button';
                toggleBtn.addEventListener('click', () =>
                    void dispatchIntent('UpdateTaskStatus', {
                        taskId: task.id,
                        status: task.status === 'completed' ? 'pending' : 'completed'
                    })
                );
                tRow.append(toggleBtn);
                pBox.append(tRow);
            }
            mCard.append(pBox);
        }
        hierarchyList.append(mCard);
    }

    // Knowledge View
    const nodes = snap.knowledge?.graph?.nodes || [];
    const edges = snap.knowledge?.graph?.edges || [];
    document.getElementById('knowledge-backend-pill').textContent = String(snap.knowledge?.searchBackend || 'bm25').toUpperCase();
    document.getElementById('knowledge-graph-counts').textContent = `${nodes.length} NODES · ${edges.length} EDGES`;
    renderKnowledgeGraphSvg(nodes, edges);

    const fromSel = document.getElementById('link-from-select');
    const toSel = document.getElementById('link-to-select');
    fromSel.replaceChildren();
    toSel.replaceChildren();
    const knwList = document.getElementById('knowledge-list');
    knwList.replaceChildren();
    for (const item of nodes) {
        const o1 = el('option', '', `${item.title} (${item.kind})`);
        o1.value = item.id;
        fromSel.append(o1);
        toSel.append(o1.cloneNode(true));

        const row = el('div', 'alternative-item');
        const head = el('div', 'flex justify-between items-center mb-1');
        head.append(el('strong', 'font-mono text-xs', item.title));
        head.append(el('span', 'pill-tag', `${item.kind} · v${item.version}`));
        row.append(head, el('div', 'text-xs', item.content));
        knwList.append(row);
    }

    // Decisions View
    const decisions = snap.decisions?.list?.decisions || [];
    const decList = document.getElementById('decisions-list');
    decList.replaceChildren();
    if (decisions.length === 0) {
        decList.append(el('div', 'font-mono text-xs text-secondary', 'No decisions staged yet.'));
    }
    for (const d of decisions) {
        const card = el('div', 'alternative-item');
        const head = el('div', 'flex justify-between items-center mb-2');
        head.append(el('strong', 'font-mono text-sm', d.prompt));
        head.append(el('span', 'pill-tag', `${d.status} · ${d.reversibility}`));
        card.append(head);
        if (d.status === 'under_review') {
            const btns = el('div', 'flex gap-2 mt-2');
            for (const alt of d.alternatives) {
                const b = el('button', 'btn btn-secondary text-xs', `COMMIT: ${alt.title}`);
                b.type = 'button';
                b.addEventListener('click', () =>
                    void dispatchIntent('CommitDecision', {
                        decisionId: d.id,
                        chosenAlternativeId: alt.id,
                        rationale: `Selected ${alt.title} after reviewing alternatives`
                    })
                );
                btns.append(b);
            }
            card.append(btns);
        } else {
            card.append(el('div', 'font-mono text-xs text-secondary', `Rationale: ${d.rationale || 'Recorded'}`));
        }
        decList.append(card);
    }

    // Reflections View
    const reflections = snap.reflections?.list?.reflections || [];
    document.getElementById('reflection-summary-pill').textContent = `${reflections.length} REFLECTIONS`;
    const refList = document.getElementById('reflections-list');
    refList.replaceChildren();
    if (reflections.length === 0) {
        refList.append(el('div', 'font-mono text-xs text-secondary', 'No reflections recorded yet.'));
    }
    for (const r of reflections) {
        const card = el('div', 'alternative-item');
        const head = el('div', 'flex justify-between items-center mb-2');
        head.append(el('strong', 'font-mono text-sm', r.subjectTitle));
        head.append(el('span', 'pill-tag', r.period));
        card.append(head, el('div', 'text-xs', `Expected: ${r.expectedOutcome} | Actual: ${r.actualOutcome}`));
        r.lessons.forEach((lesson, idx) => {
            const row = el('div', 'flex justify-between items-center gap-2 mt-2');
            row.append(el('span', 'font-mono text-xs', `Lesson: ${lesson}`));
            const promoted = r.promotedLessonIndexes.includes(idx);
            const btn = el('button', 'btn btn-secondary text-xxs', promoted ? 'PROMOTED' : 'PROMOTE TO KNOWLEDGE');
            btn.type = 'button';
            btn.disabled = promoted;
            btn.addEventListener('click', () =>
                void dispatchIntent('PromoteLessonToKnowledge', { reflectionId: r.id, lessonIndex: idx })
            );
            row.append(btn);
            card.append(row);
        });
        refList.append(card);
    }

    // System & Registry Health
    document.getElementById('kernel-version').textContent = `v${metrics.version || '0.0.3'}`;
    document.getElementById('kernel-state-label').textContent = `${String(health.state || '').toUpperCase()} · ${String(health.status || '').toUpperCase()}`;
    const indicator = document.getElementById('kernel-health-indicator');
    const isHealthy = health.status === 'Healthy' && health.state === 'Ready';
    indicator.classList.toggle('active', isHealthy);
    indicator.classList.toggle('attention', !isHealthy);

    const metricsSummary = document.getElementById('kernel-metrics-summary');
    metricsSummary.replaceChildren(
        el('div', '', `CMD: ${metrics.commandsProcessed ?? 0} · QRY: ${metrics.queriesProcessed ?? 0} · EVT: ${metrics.eventsPublished ?? 0}`),
        el('div', '', `SVC: ${metrics.registeredServices ?? 0} · ENG: ${metrics.registeredEngines ?? 0} · FAIL: ${metrics.isolatedFailures ?? 0}`),
        el('div', '', `QUEUE BG DEFER: ${snap.kernel.attentionPolicy?.deferBackground ? 'ON' : 'OFF'}`)
    );

    const tbody = document.getElementById('registry-health-tbody');
    tbody.replaceChildren();
    for (const s of health.services || []) {
        const tr = el('tr');
        tr.append(el('td', '', s.id), el('td', '', 'SERVICE'), el('td', '', s.status), el('td', '', s.consecutiveFailures), el('td', '', s.totalFailures));
        tbody.append(tr);
    }
    for (const e of health.engines || []) {
        const tr = el('tr');
        tr.append(el('td', '', e.id), el('td', '', 'ENGINE'), el('td', '', e.status), el('td', '', e.consecutiveFailures), el('td', '', e.totalFailures));
        tbody.append(tr);
    }

    // Event Stream
    const filter = state.eventFilter.trim().toLowerCase();
    document.getElementById('event-filter-label').textContent = filter ? `FILTER: ${filter.toUpperCase()}` : 'ALL EVENTS';
    const eventsEl = document.getElementById('event-stream-list');
    eventsEl.replaceChildren();
    const filteredEvents = [...(snap.recentEvents || [])].reverse().filter(ev => !filter || JSON.stringify(ev).toLowerCase().includes(filter)).slice(0, 30);
    for (const ev of filteredEvents) {
        const row = el('div', 'event-row');
        row.append(el('div', 'event-time', formatClock(new Date(ev.timestamp))), el('div', '', ev.type));
        eventsEl.append(row);
    }
}

function wireEvents() {
    document.getElementById('observation-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const summaryInput = document.getElementById('obs-summary');
        const summary = summaryInput.value.trim();
        if (!summary) return;
        await dispatchIntent('SubmitObservation', {
            dimension: document.getElementById('obs-dimension').value,
            signal: document.getElementById('obs-signal').value,
            intensity: Number(document.getElementById('obs-intensity').value),
            summary
        });
        summaryInput.value = '';
    });

    document.getElementById('assess-now-btn').addEventListener('click', () => void dispatchIntent('AssessAgency', {}));

    document.getElementById('ai-synthesize-btn').addEventListener('click', async () => {
        const feedback = document.getElementById('intent-feedback');
        const res = await apiJson('/api/ai/synthesize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                purpose: 'agency-guidance',
                text: `Score ${state.snapshot?.agency?.score?.score}. Constraints: ${(state.snapshot?.agency?.constraints?.constraints || []).map(c => c.title).join(', ')}`
            })
        });
        feedback.textContent = res.output;
    });

    document.getElementById('quick-focus-btn').addEventListener('click', () => {
        const active = state.snapshot?.attention?.focusState?.activeSession;
        if (active) {
            void dispatchIntent('CompleteFocusSession', { sessionId: active.id, completedNaturally: true });
        } else {
            void dispatchIntent('StartFocusSession', { label: 'Deep Work Block', targetMinutes: 45 });
        }
    });

    document.getElementById('mission-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const title = document.getElementById('mission-title');
        const purpose = document.getElementById('mission-purpose');
        await dispatchIntent('CreateMission', { title: title.value, purpose: purpose.value });
        title.value = '';
        purpose.value = '';
    });

    document.getElementById('project-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const missionId = document.getElementById('project-mission-select').value;
        const title = document.getElementById('project-title');
        if (!missionId) return;
        await dispatchIntent('CreateProject', { missionId, title: title.value });
        title.value = '';
    });

    document.getElementById('task-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const projectId = document.getElementById('task-project-select').value;
        const title = document.getElementById('task-title');
        if (!projectId) return;
        await dispatchIntent('CreateTask', { projectId, title: title.value });
        title.value = '';
    });

    document.getElementById('knowledge-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const title = document.getElementById('knw-title');
        const kind = document.getElementById('knw-kind').value;
        const content = document.getElementById('knw-content');
        const tags = document.getElementById('knw-tags').value.split(',').map(s => s.trim()).filter(Boolean);
        await dispatchIntent('AddKnowledgeItem', { title: title.value, kind, content: content.value, tags });
        title.value = '';
        content.value = '';
    });

    document.getElementById('knowledge-link-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const fromId = document.getElementById('link-from-select').value;
        const toId = document.getElementById('link-to-select').value;
        const relation = document.getElementById('link-relation-select').value;
        const rationale = document.getElementById('link-rationale').value;
        if (!fromId || !toId) return;
        await dispatchIntent('LinkKnowledge', { fromId, toId, relation, rationale });
    });

    document.getElementById('decision-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const prompt = document.getElementById('dec-prompt');
        const alt1 = document.getElementById('dec-alt1');
        const alt2 = document.getElementById('dec-alt2');
        const reversibility = document.getElementById('dec-reversibility').value;
        await dispatchIntent('CreateDecision', {
            prompt: prompt.value,
            reversibility,
            alternatives: [{ title: alt1.value }, { title: alt2.value }]
        });
        prompt.value = '';
        alt1.value = '';
        alt2.value = '';
    });

    document.getElementById('reflection-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const lesson = document.getElementById('ref-lesson').value.trim();
        await dispatchIntent('RecordReflection', {
            period: document.getElementById('ref-period').value,
            subjectTitle: document.getElementById('ref-subject').value,
            expectedOutcome: document.getElementById('ref-expected').value,
            actualOutcome: document.getElementById('ref-actual').value,
            lessons: lesson ? [lesson] : []
        });
        document.getElementById('ref-subject').value = '';
        document.getElementById('ref-expected').value = '';
        document.getElementById('ref-actual').value = '';
        document.getElementById('ref-lesson').value = '';
    });

    document.getElementById('global-search-form').addEventListener('submit', async ev => {
        ev.preventDefault();
        const q = document.getElementById('global-search-input').value.trim();
        const t0 = performance.now();
        const res = await apiJson('/api/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'SearchKnowledge', payload: { query: q } })
        });
        const dt = (performance.now() - t0).toFixed(1);
        document.getElementById('search-latency-pill').textContent = `${dt}MS · ${(res.output?.backend || 'LOCAL').toUpperCase()}`;
        const container = document.getElementById('global-search-results');
        container.replaceChildren();
        for (const item of res.output?.items || []) {
            const box = el('div', 'alternative-item');
            box.append(el('div', 'font-mono text-xs font-bold', `${item.title} [${item.kind}]`), el('div', 'text-xs', item.content));
            container.append(box);
        }
        if ((res.output?.items || []).length === 0) {
            container.append(el('div', 'font-mono text-xs text-secondary', 'No matching items found.'));
        }
    });

    document.getElementById('toggle-defer-btn').addEventListener('click', async () => {
        const current = Boolean(state.snapshot?.kernel?.attentionPolicy?.deferBackground);
        await apiJson('/api/kernel/policy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deferBackground: !current })
        });
        await refreshSnapshot();
    });

    document.getElementById('theme-select').addEventListener('change', ev => {
        localStorage.setItem(THEME_KEY, ev.target.value);
        applySavedTheme();
    });

    document.getElementById('apply-mode-btn').addEventListener('click', () => {
        const mode = document.getElementById('mode-select').value;
        void dispatchIntent('SetOperatingMode', { mode, reason: 'User settings selection' });
    });

    document.getElementById('export-backup-btn').addEventListener('click', async () => {
        const passphrase = document.getElementById('backup-passphrase').value;
        const out = await apiJson('/api/backup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ passphrase })
        });
        document.getElementById('backup-json-box').value = JSON.stringify(out.backup, null, 2);
        document.getElementById('backup-feedback').textContent = out.encrypted ? 'Encrypted AES-256-GCM backup exported.' : 'Plaintext snapshot exported.';
    });

    document.getElementById('restore-backup-btn').addEventListener('click', async () => {
        const raw = document.getElementById('backup-json-box').value.trim();
        const passphrase = document.getElementById('backup-passphrase').value;
        if (!raw) return;
        await apiJson('/api/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ backup: JSON.parse(raw), passphrase })
        });
        document.getElementById('backup-feedback').textContent = 'Backup restored successfully.';
        await refreshSnapshot();
    });

    document.querySelectorAll('nav a[data-view]').forEach(link => {
        link.addEventListener('click', ev => {
            ev.preventDefault();
            switchView(link.getAttribute('data-view') || 'home');
        });
    });

    const setPalette = open => {
        const b = document.getElementById('command-palette');
        b.hidden = !open;
        if (open) document.getElementById('palette-search-input').focus();
    };
    document.getElementById('open-command-btn').addEventListener('click', () => setPalette(true));
    document.getElementById('close-palette-btn').addEventListener('click', () => setPalette(false));
    document.getElementById('command-palette').addEventListener('click', ev => {
        if (ev.target === ev.currentTarget) setPalette(false);
    });
    document.getElementById('palette-search-input').addEventListener('input', ev => {
        state.eventFilter = ev.target.value;
        render();
    });
    document.getElementById('clear-filter-btn').addEventListener('click', () => {
        state.eventFilter = '';
        document.getElementById('palette-search-input').value = '';
        render();
    });
    document.querySelectorAll('#command-palette [data-cmd]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const cmd = btn.getAttribute('data-cmd');
            if (cmd) {
                await dispatchIntent(cmd, {});
                setPalette(false);
            }
        });
    });
    document.querySelectorAll('#command-palette [data-nav]').forEach(btn => {
        btn.addEventListener('click', () => {
            switchView(btn.getAttribute('data-nav') || 'home');
            setPalette(false);
        });
    });

    window.addEventListener('keydown', ev => {
        if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
            ev.preventDefault();
            setPalette(document.getElementById('command-palette').hidden);
        } else if (ev.key === 'Escape') {
            setPalette(false);
        }
    });

    if (typeof EventSource !== 'undefined') {
        const sse = new EventSource('/api/events');
        let timer = null;
        const schedule = () => {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                void refreshSnapshot();
            }, 90);
        };
        sse.onmessage = schedule;
        for (const evType of [
            'ObservationRegistered',
            'AgencyAssessed',
            'InterventionRecommended',
            'InterventionAccepted',
            'InterventionRejected',
            'InterventionCompleted',
            'MissionCreated',
            'TaskStatusUpdated',
            'DecisionCreated',
            'DecisionCommitted',
            'KnowledgeItemCreated',
            'KnowledgeLinked',
            'ReflectionRecorded',
            'FocusSessionStarted',
            'FocusSessionCompleted',
            'OperatingModeChanged',
            'IntentDispatched',
            'LearningTopicAdded',
            'PracticeSessionRecorded',
            'RecallReviewed',
            'ExperimentCreated',
            'ExperimentEvaluated',
            'HabitTickRecorded',
            'HealthMetricLogged',
            'RecoveryChecked',
            'RecoveryAlertRaised',
            'FinanceEntryRecorded',
            'ReserveSnapshotUpdated',
            'RunwayAlertRaised',
            'ContactUpserted',
            'RelationshipTouchLogged',
            'CoreValueDefined',
            'AlignmentChecked',
            'OperatingRuleUpserted',
            'OperatingRulesEvaluated',
            'SimulationCompleted'
        ]) {
            sse.addEventListener(evType, schedule);
        }
    }

    // Register Service Worker for offline PWA support
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {
            // SW registration failed (e.g., file protocol, unsupported)
        });
    }
}

applySavedTheme();
updateClocks();
setInterval(updateClocks, 15_000);
wireEvents();
const initialHash = window.location.hash.replace('#', '');
if (initialHash) switchView(initialHash);
void refreshSnapshot();
