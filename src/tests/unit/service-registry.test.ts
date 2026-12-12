// src/tests/unit/service-registry.test.ts

import test from 'node:test';
import assert from 'node:assert/strict';

import { AurelianKernel } from '../../kernel/core/AurelianKernel.ts';
import { KernelEvents } from '../../kernel/interfaces/index.ts';
import type { PlatformService } from '../../kernel/interfaces/index.ts';
import { LocalServiceRegistry } from '../../kernel/registry/LocalServiceRegistry.ts';
import { MockEngine } from '../../testing/MockEngine.ts';

function makeService(
    id: string,
    log: string[],
    opts: { dependencies?: string[]; failStart?: boolean } = {}
): PlatformService {
    return {
        id,
        name: `Service ${id}`,
        version: '1.0.0',
        dependencies: opts.dependencies ?? [],
        async initialize() {
            log.push(`init:${id}`);
        },
        async start() {
            log.push(`start:${id}`);
            if (opts.failStart) throw new Error(`Service ${id} failed start`);
        },
        async stop() {
            log.push(`stop:${id}`);
        },
        async dispose() {
            log.push(`dispose:${id}`);
        }
    };
}

test('service registry and kernel service lifecycle', async (t) => {
    await t.test('enforces id uniqueness and snapshot semantics', () => {
        const reg = new LocalServiceRegistry();
        const svc = makeService('svc:a', []);
        reg.register(svc);
        assert.equal(reg.size, 1);
        assert.equal(reg.has('svc:a'), true);
        assert.throws(() => reg.register(svc), /already registered/);
        assert.equal(reg.unregister('svc:a'), true);
        assert.equal(reg.size, 0);
    });

    await t.test('boots services before engines and stops engines before services (RFC-001 §9)', async () => {
        const kernel = new AurelianKernel();
        const order: string[] = [];

        kernel.services.register(makeService('svc:1', order));
        kernel.services.register(makeService('svc:2', order, { dependencies: ['svc:1'] }));
        const engine = new MockEngine({ id: 'eng:1' });
        const origInit = engine.initialize.bind(engine);
        engine.initialize = async () => {
            order.push('init:eng:1');
            return origInit();
        };
        const origStop = engine.stop.bind(engine);
        engine.stop = async () => {
            order.push('stop:eng:1');
            return origStop();
        };
        kernel.registry.register(engine);

        const svcEvents: string[] = [];
        kernel.eventBus.subscribe(KernelEvents.ServiceRegistered, e => {
            svcEvents.push((e.payload as { serviceId: string }).serviceId);
        });

        await kernel.boot();
        assert.deepEqual(svcEvents, ['svc:1', 'svc:2']);
        assert.equal(kernel.getMetrics().registeredServices, 2);
        assert.equal(kernel.getHealth().services?.length, 2);

        const initSvcIdx = order.indexOf('start:svc:2');
        const initEngIdx = order.indexOf('init:eng:1');
        assert.ok(initSvcIdx < initEngIdx, 'services must start before engines initialize');

        await kernel.shutdown();
        const stopEngIdx = order.indexOf('stop:eng:1');
        const stopSvcIdx = order.indexOf('stop:svc:2');
        assert.ok(stopEngIdx < stopSvcIdx, 'engines must stop before services stop');
        assert.ok(order.indexOf('stop:svc:2') < order.indexOf('stop:svc:1'), 'services stop in reverse order');
    });

    await t.test('missing service dependency fails Validating and enters SafeMode', async () => {
        const kernel = new AurelianKernel();
        kernel.services.register(makeService('svc:child', [], { dependencies: ['svc:missing'] }));

        await assert.rejects(() => kernel.boot(), /requires missing service svc:missing/);
        assert.equal(kernel.state, 'SafeMode');
        assert.equal(kernel.getHealth().status, 'Unhealthy');
    });
});
