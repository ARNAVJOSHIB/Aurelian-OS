// src/tests/stress/performance.test.ts
//
// Performance budgets for the kernel, derived from MSS §16.
//
// MSS §16 states two hard numbers: cold startup < 2 s and local search < 100 ms. Neither
// is a kernel budget on its own — the kernel is one component of each path — so the
// budgets below are the kernel's derived share, stated explicitly rather than left to
// the reader to infer:
//
//   * Boot: 200 ms with 10 engines — 10% of the 2 s cold-start budget. The kernel does
//     orchestration only; storage, UI and AI provider setup must fit in the remainder.
//   * Dispatch overhead: 1 ms average. Local search must complete in 100 ms including the
//     search itself, so routing has to be an insignificant fraction of it. If kernel
//     overhead ever approaches the budget of the work it routes, the abstraction has
//     stopped being free.
//
// The ceilings carry deliberate headroom (typically 20–100x the observed figure) because
// this suite runs on developer laptops and CI containers alike. They exist to catch an
// order-of-magnitude regression, not to benchmark the host.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { LocalEventBus } from '../../kernel/event-bus/LocalEventBus.ts';
import type { Event } from '../../kernel/interfaces/index.ts';
import { MockEngine, makeCommand, makeQuery } from '../../testing/MockEngine.ts';

/** Kernel share of the MSS §16 cold-start budget, in milliseconds. */
const BOOT_BUDGET_MS = 200;

/** Kernel dispatch overhead per command or query, in milliseconds. */
const DISPATCH_OVERHEAD_BUDGET_MS = 1;

/** Delivery cost per subscriber per event, in milliseconds. */
const EVENT_DELIVERY_BUDGET_MS = 0.01;

const WARMUP = 200;
const SAMPLES = 2000;

function report(label: string, measured: number, budget: number, unit = 'ms'): string {
    return `${label}: ${measured.toFixed(4)}${unit} exceeds the ${budget}${unit} budget`;
}

async function readyKernel(engines = 1): Promise<AurelianKernel> {
    const kernel = new AurelianKernel();
    for (let i = 0; i < engines; i++) {
        kernel.registry.register(new MockEngine({
            id: `perf-${i}`, commandTypes: ['Work'], queryTypes: ['Ask']
        }));
    }
    await kernel.boot();
    return kernel;
}

test('performance budgets', async (t) => {
    await t.test(`boots 10 engines within ${BOOT_BUDGET_MS}ms`, async () => {
        const kernel = new AurelianKernel();
        for (let i = 0; i < 10; i++) kernel.registry.register(new MockEngine({ id: `e-${i}` }));

        const start = performance.now();
        await kernel.boot();
        const elapsed = performance.now() - start;

        assert.ok(elapsed < BOOT_BUDGET_MS, report('boot', elapsed, BOOT_BUDGET_MS));
        // The kernel's own measurement must agree with the wall clock, or the metric is
        // decorative rather than usable for regression detection.
        const reported = kernel.getMetrics().bootTime ?? Infinity;
        assert.ok(reported <= elapsed + 1, `reported bootTime ${reported} exceeds measured ${elapsed}`);
    });

    await t.test(`command dispatch overhead stays under ${DISPATCH_OVERHEAD_BUDGET_MS}ms`, async () => {
        const kernel = await readyKernel();
        for (let i = 0; i < WARMUP; i++) await kernel.commandBus.dispatch(makeCommand('Work'));

        const start = performance.now();
        for (let i = 0; i < SAMPLES; i++) await kernel.commandBus.dispatch(makeCommand('Work'));
        const average = (performance.now() - start) / SAMPLES;

        assert.ok(
            average < DISPATCH_OVERHEAD_BUDGET_MS,
            report('average command dispatch', average, DISPATCH_OVERHEAD_BUDGET_MS)
        );
    });

    await t.test(`query dispatch overhead stays under ${DISPATCH_OVERHEAD_BUDGET_MS}ms`, async () => {
        const kernel = await readyKernel();
        for (let i = 0; i < WARMUP; i++) await kernel.queryBus.execute(makeQuery('Ask'));

        const start = performance.now();
        for (let i = 0; i < SAMPLES; i++) await kernel.queryBus.execute(makeQuery('Ask'));
        const average = (performance.now() - start) / SAMPLES;

        assert.ok(
            average < DISPATCH_OVERHEAD_BUDGET_MS,
            report('average query dispatch', average, DISPATCH_OVERHEAD_BUDGET_MS)
        );

        // Independently confirm the kernel's own latency accounting is in the same
        // ballpark, so the metric can be trusted in production where no harness watches.
        const m = kernel.getMetrics();
        assert.equal(m.query.count, WARMUP + SAMPLES);
        assert.ok(m.query.averageMs < DISPATCH_OVERHEAD_BUDGET_MS, report('reported query average', m.query.averageMs, DISPATCH_OVERHEAD_BUDGET_MS));
    });

    await t.test('1000 sequential queries fit inside the 100ms local-search budget', async () => {
        // Not a search benchmark: it establishes that routing consumes a negligible
        // fraction of the budget the search itself has to live within (MSS §16).
        const kernel = await readyKernel();
        for (let i = 0; i < WARMUP; i++) await kernel.queryBus.execute(makeQuery('Ask'));

        const start = performance.now();
        for (let i = 0; i < 1000; i++) await kernel.queryBus.execute(makeQuery('Ask'));
        const elapsed = performance.now() - start;

        assert.ok(elapsed < 100, report('1000 queries', elapsed, 100));
    });

    await t.test('routing cost does not scale badly with the number of engines', async () => {
        // Routing is a linear scan of the registry. Ten engines with the last one matching
        // must not cost noticeably more than one, or every engine added to the platform
        // would tax every dispatch.
        const measure = async (engineCount: number): Promise<number> => {
            const kernel = new AurelianKernel();
            for (let i = 0; i < engineCount - 1; i++) {
                kernel.registry.register(new MockEngine({ id: `filler-${i}`, commandTypes: ['Other'] }));
            }
            kernel.registry.register(new MockEngine({ id: 'target', commandTypes: ['Work'] }));
            await kernel.boot();

            for (let i = 0; i < WARMUP; i++) await kernel.commandBus.dispatch(makeCommand('Work'));
            const start = performance.now();
            for (let i = 0; i < SAMPLES; i++) await kernel.commandBus.dispatch(makeCommand('Work'));
            return (performance.now() - start) / SAMPLES;
        };

        const one = await measure(1);
        const ten = await measure(10);

        assert.ok(ten < DISPATCH_OVERHEAD_BUDGET_MS, report('10-engine dispatch', ten, DISPATCH_OVERHEAD_BUDGET_MS));
        // Absolute rather than ratio-based: at microsecond scale a ratio is mostly noise.
        assert.ok(
            ten - one < 0.1,
            `adding 9 engines cost ${(ten - one).toFixed(4)}ms per dispatch, which is more than 0.1ms`
        );
    });

    await t.test(`event delivery costs under ${EVENT_DELIVERY_BUDGET_MS}ms per subscriber`, () => {
        const bus = new LocalEventBus();
        const subscribers = 500;
        const events = 200;
        let received = 0;
        for (let i = 0; i < subscribers; i++) bus.subscribe('Ping', () => { received += 1; });

        const event: Event = { id: 'e-1', type: 'Ping', payload: null, timestamp: Date.now() };
        const start = performance.now();
        for (let i = 0; i < events; i++) bus.publish(event);
        const elapsed = performance.now() - start;

        assert.equal(received, subscribers * events, 'every delivery must actually have happened');
        const perDelivery = elapsed / (subscribers * events);
        assert.ok(
            perDelivery < EVENT_DELIVERY_BUDGET_MS,
            report('per-delivery cost', perDelivery, EVENT_DELIVERY_BUDGET_MS)
        );
    });

    await t.test('observability is cheap enough to poll', async () => {
        // Metrics are assembled on demand. If reading them were expensive, monitoring
        // would perturb the thing it measures, which RFC-001 §12 forbids.
        const kernel = await readyKernel();
        const start = performance.now();
        for (let i = 0; i < 1000; i++) {
            kernel.getMetrics();
            kernel.getHealth();
        }
        const average = (performance.now() - start) / 1000;
        assert.ok(average < 1, report('getMetrics + getHealth', average, 1));
    });
});
