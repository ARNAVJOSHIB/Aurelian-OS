// src/playground/scenarios/stress.ts
//
// A human-readable demonstration of the kernel under load. This prints; it does not
// assert. Correctness under load is enforced by `src/tests/stress/*.test.ts` — this
// script exists so a developer can watch the platform behave and read the numbers.
//
// Run: npm run stress

import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { EchoEngine } from '../engines/EchoEngine.ts';
import { FailureEngine } from '../engines/FailureEngine.ts';
import { SlowEngine } from '../engines/SlowEngine.ts';
import { KernelEvents } from '../../kernel/interfaces/index.ts';
import type { KernelState, LatencyMetrics } from '../../kernel/interfaces/index.ts';

const COMMAND_COUNT = 1000;
const QUERY_COUNT = 500;
const EVENT_COUNT = 500;

const ms = (n: number): string => `${n.toFixed(3)}ms`;

function printLatency(label: string, l: LatencyMetrics): void {
    console.log(
        `  ${label.padEnd(8)} count=${String(l.count).padStart(5)}  ` +
        `avg=${ms(l.averageMs).padStart(10)}  peak=${ms(l.peakMs).padStart(10)}  total=${ms(l.totalMs)}`
    );
}

async function runStressTest(): Promise<void> {
    console.log('--- AURELIAN OS KERNEL STRESS SCENARIO ---\n');

    const kernel = new AurelianKernel();

    // Watching the lifecycle is the point of the scenario: the transition trail shows the
    // kernel walking RM-001 §3 rather than merely arriving at Ready.
    const trail: KernelState[] = [];
    kernel.eventBus.subscribe(KernelEvents.StateChanged, e => {
        trail.push((e.payload as { next: KernelState }).next);
    });

    kernel.registry.register(new EchoEngine());
    kernel.registry.register(new FailureEngine(false));
    kernel.registry.register(new SlowEngine());

    await kernel.boot();
    console.log(`Booted in ${ms(kernel.getMetrics().bootTime ?? 0)} via ${trail.join(' -> ')}\n`);

    console.log(`Dispatching ${COMMAND_COUNT} commands (5% graceful failures, 5% hard crashes)...`);
    const commandPromises = Array.from({ length: COMMAND_COUNT }, (_, i) => {
        const type =
            i % 20 === 0 ? 'FailHardCommand' :
            i % 10 === 0 ? 'FailCommand' :
            'EchoCommand';
        return kernel.commandBus.dispatch({
            id: `cmd-${i}`,
            type,
            payload: { data: i },
            metadata: { correlationId: `corr-${i}`, source: 'stress-scenario', createdAt: Date.now() }
        });
    });

    console.log(`Executing ${QUERY_COUNT} queries...`);
    const queryPromises = Array.from({ length: QUERY_COUNT }, (_, i) =>
        kernel.queryBus.execute({
            id: `qry-${i}`,
            type: 'EchoQuery',
            payload: { data: i },
            metadata: { correlationId: `corr-q-${i}`, source: 'stress-scenario', createdAt: Date.now() }
        })
    );

    console.log(`Publishing ${EVENT_COUNT} events...`);
    for (let i = 0; i < EVENT_COUNT; i++) {
        kernel.eventBus.publish({
            id: `evt-${i}`,
            type: 'StressEvent',
            payload: { data: i },
            timestamp: Date.now()
        });
    }

    await Promise.allSettled([...commandPromises, ...queryPromises]);

    const m = kernel.getMetrics();

    console.log('\n--- THROUGHPUT ---');
    console.log(`  commands  ${m.commandsProcessed} processed, ${m.failedCommands} failed`);
    console.log(`  queries   ${m.queriesProcessed} processed, ${m.failedQueries} failed`);
    console.log(`  events    ${m.eventsPublished} published, ${m.failedEvents} delivery failures`);
    console.log(`  engines   ${m.registeredEngines} registered, ${m.engineFailures} crashes contained`);
    console.log(`  rejected  ${m.rejectedDispatches} dispatches refused by the lifecycle guard`);

    console.log('\n--- LATENCY ---');
    // Everything above was dispatched concurrently, so each figure is end-to-end wall
    // clock including time queued behind the rest of the burst. It is not per-dispatch
    // overhead — see src/tests/stress/performance.test.ts for that, measured serially.
    printLatency('command', m.command);
    printLatency('query', m.query);

    console.log('\n--- RESOURCES ---');
    console.log(`  heap used  ${(m.memoryUsage.heapUsed / 1024 / 1024).toFixed(2)} MB`);
    console.log(`  rss        ${(m.memoryUsage.rss / 1024 / 1024).toFixed(2)} MB`);
    console.log(`  cpu time   ${(m.cpuTime / 1000).toFixed(2)} ms`);
    console.log(`  uptime     ${m.uptime} ms`);

    console.log('\n--- HEALTH ---');
    const health = kernel.getHealth();
    console.log(`  aggregate  ${health.status} (state: ${health.state})`);
    for (const c of health.engines) {
        const detail = c.detail === undefined ? '' : ` — ${c.detail}`;
        console.log(
            `  ${c.id.padEnd(20)} ${c.status.padEnd(10)} ` +
            `streak=${c.consecutiveFailures} total=${c.totalFailures}${detail}`
        );
    }

    console.log('\n--- LIFECYCLE ---');
    console.log('  pausing...');
    await kernel.pause();
    console.log(`  state: ${kernel.state}`);
    try {
        await kernel.commandBus.dispatch({
            id: 'cmd-while-paused',
            type: 'EchoCommand',
            payload: {},
            metadata: { correlationId: 'corr-paused', source: 'stress-scenario', createdAt: Date.now() }
        });
        console.log('  UNEXPECTED: dispatch succeeded while paused');
    } catch (err) {
        console.log(`  dispatch correctly refused: ${(err as Error).message}`);
    }
    await kernel.resume();
    console.log(`  resumed, state: ${kernel.state}`);

    console.log('  shutting down...');
    await kernel.shutdown();
    console.log(`  state: ${kernel.state}`);

    console.log('  restarting...');
    await kernel.boot();
    console.log(`  state: ${kernel.state}`);
    await kernel.shutdown();

    console.log('\nScenario complete.');
}

runStressTest().catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
});
