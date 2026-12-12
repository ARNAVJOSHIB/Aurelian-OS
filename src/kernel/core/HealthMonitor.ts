// src/kernel/core/HealthMonitor.ts
//
// Component health tracking (RFC-001 §4 "monitor component health", §12 observability).
//
// The monitor is passive: it records outcomes reported by the kernel rather than
// probing engines itself. Active probing would mean the kernel calling into engines
// on a timer, which would both violate "observability shall not modify platform
// behavior" (RFC-001 §12) and consume attention the Attention Scheduler governs.

import type { ComponentHealth, HealthStatus, EngineId } from '../interfaces/index.ts';
import { HealthStatuses } from '../interfaces/index.ts';

/** Consecutive failures before a component is considered Degraded. */
const DEGRADED_THRESHOLD = 1;

/** Consecutive failures before a component is considered Unhealthy. */
const UNHEALTHY_THRESHOLD = 3;

interface MutableHealth {
    consecutiveFailures: number;
    totalFailures: number;
    lastFailureAt: number | null;
    detail?: string;
}

export class HealthMonitor {
    readonly #components = new Map<EngineId, MutableHealth>();

    /** Registers a component as tracked and Healthy. Idempotent. */
    track(id: EngineId): void {
        if (!this.#components.has(id)) {
            this.#components.set(id, {
                consecutiveFailures: 0,
                totalFailures: 0,
                lastFailureAt: null
            });
        }
    }

    untrack(id: EngineId): void {
        this.#components.delete(id);
    }

    /** Clears the consecutive-failure streak. Cumulative totals are retained. */
    recordSuccess(id: EngineId): void {
        this.track(id);
        const c = this.#components.get(id);
        if (!c) return;
        c.consecutiveFailures = 0;
        delete c.detail;
    }

    recordFailure(id: EngineId, detail?: string): void {
        this.track(id);
        const c = this.#components.get(id);
        if (!c) return;
        c.consecutiveFailures += 1;
        c.totalFailures += 1;
        c.lastFailureAt = Date.now();
        if (detail !== undefined) c.detail = detail;
    }

    #statusOf(c: MutableHealth): HealthStatus {
        if (c.consecutiveFailures >= UNHEALTHY_THRESHOLD) return HealthStatuses.Unhealthy;
        if (c.consecutiveFailures >= DEGRADED_THRESHOLD) return HealthStatuses.Degraded;
        return HealthStatuses.Healthy;
    }

    componentHealth(id: EngineId): ComponentHealth {
        const c = this.#components.get(id);
        if (!c) {
            return {
                id,
                status: HealthStatuses.Unknown,
                consecutiveFailures: 0,
                totalFailures: 0,
                lastFailureAt: null
            };
        }
        const health: ComponentHealth = {
            id,
            status: this.#statusOf(c),
            consecutiveFailures: c.consecutiveFailures,
            totalFailures: c.totalFailures,
            lastFailureAt: c.lastFailureAt
        };
        if (c.detail !== undefined) health.detail = c.detail;
        return health;
    }

    allComponentHealth(): ComponentHealth[] {
        return Array.from(this.#components.keys(), id => this.componentHealth(id));
    }

    /**
     * Aggregate status across tracked components: the worst individual status wins.
     * One Unhealthy engine makes the platform Unhealthy, because callers depending on
     * that capability are fully broken even though others are fine.
     */
    aggregateStatus(): HealthStatus {
        const all = this.allComponentHealth();
        if (all.length === 0) return HealthStatuses.Unknown;
        if (all.some(c => c.status === HealthStatuses.Unhealthy)) return HealthStatuses.Unhealthy;
        if (all.some(c => c.status === HealthStatuses.Degraded)) return HealthStatuses.Degraded;
        return HealthStatuses.Healthy;
    }
}
