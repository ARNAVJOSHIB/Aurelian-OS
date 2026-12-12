// src/kernel/scheduling/AttentionCommandQueue.ts
//
// Domain-agnostic priority and focus-protection command queue (RFC-001 §5, §10; RFC-003 §4.2).
// Fast-paths immediately when no deferral or concurrency cap is active so unqueued workloads
// pay zero scheduling overhead.

import type { AttentionPolicy, CommandPriority } from '../interfaces/index.ts';

const PRIORITY_RANK: Readonly<Record<CommandPriority, number>> = {
    critical: 0,
    focused: 1,
    normal: 2,
    background: 3
} as const;

interface QueuedTask<T> {
    readonly priority: CommandPriority;
    readonly sequence: number;
    readonly run: () => Promise<T>;
    readonly resolve: (value: T) => void;
    readonly reject: (reason: unknown) => void;
}

export class AttentionCommandQueue {
    #policy: AttentionPolicy = { deferBackground: false };
    #active = 0;
    #sequence = 0;
    readonly #pending: Array<QueuedTask<unknown>> = [];

    getPolicy(): AttentionPolicy {
        return { ...this.#policy };
    }

    setPolicy(update: Partial<AttentionPolicy>): void {
        if (update.deferBackground !== undefined) {
            this.#policy.deferBackground = update.deferBackground;
        }
        if (update.maxConcurrency !== undefined) {
            if (
                update.maxConcurrency !== Infinity &&
                (!Number.isInteger(update.maxConcurrency) || update.maxConcurrency < 1)
            ) {
                throw new RangeError('maxConcurrency must be a positive integer or Infinity.');
            }
            this.#policy.maxConcurrency = update.maxConcurrency;
        }
        this.#drain();
    }

    get pendingCount(): number {
        return this.#pending.length;
    }

    get activeCount(): number {
        return this.#active;
    }

    canRunImmediately(priority: CommandPriority): boolean {
        const cap = this.#policy.maxConcurrency ?? Infinity;
        const mustDefer = this.#policy.deferBackground && priority === 'background';
        return !mustDefer && this.#active < cap && this.#pending.length === 0;
    }

    enterDirect(): void {
        this.#active += 1;
    }

    exitDirect(): void {
        if (this.#active > 0) this.#active -= 1;
        if (this.#pending.length > 0) this.#drain();
    }

    waitTurn(priority: CommandPriority): Promise<void> {
        if (this.canRunImmediately(priority)) {
            this.enterDirect();
            return Promise.resolve();
        }
        return this.enqueue(priority, async () => {
            // Re-acquire active slot for caller's finally { exitDirect() }.
            this.#active += 1;
        });
    }

    enqueue<T>(priority: CommandPriority, run: () => Promise<T>): Promise<T> {
        const cap = this.#policy.maxConcurrency ?? Infinity;
        const mustDefer = this.#policy.deferBackground && priority === 'background';
        const hasCapacity = this.#active < cap;

        // Zero-overhead fast path when unthrottled and not deferred.
        if (!mustDefer && hasCapacity && this.#pending.length === 0) {
            return this.#executeDirect(run);
        }

        return new Promise<T>((resolve, reject) => {
            this.#sequence += 1;
            const task: QueuedTask<unknown> = {
                priority,
                sequence: this.#sequence,
                run,
                resolve: resolve as (value: unknown) => void,
                reject
            };
            this.#insertOrdered(task);
            this.#drain();
        });
    }

    cancelPending(reason: Error): number {
        const cancelled = this.#pending.splice(0, this.#pending.length);
        for (const item of cancelled) {
            item.reject(reason);
        }
        return cancelled.length;
    }

    #insertOrdered(task: QueuedTask<unknown>): void {
        const rank = PRIORITY_RANK[task.priority];
        let index = this.#pending.length;
        for (let i = 0; i < this.#pending.length; i++) {
            const existing = this.#pending[i]!;
            const existingRank = PRIORITY_RANK[existing.priority];
            if (rank < existingRank || (rank === existingRank && task.sequence < existing.sequence)) {
                index = i;
                break;
            }
        }
        this.#pending.splice(index, 0, task);
    }

    #drain(): void {
        const cap = this.#policy.maxConcurrency ?? Infinity;

        while (this.#active < cap && this.#pending.length > 0) {
            const nextIndex = this.#pending.findIndex(
                t => !(this.#policy.deferBackground && t.priority === 'background')
            );
            if (nextIndex === -1) break;

            const [task] = this.#pending.splice(nextIndex, 1);
            if (!task) break;

            this.#active += 1;
            Promise.resolve()
                .then(() => task.run())
                .then(
                    value => {
                        this.#active -= 1;
                        task.resolve(value);
                        this.#drain();
                    },
                    err => {
                        this.#active -= 1;
                        task.reject(err);
                        this.#drain();
                    }
                );
        }
    }

    async #executeDirect<T>(run: () => Promise<T>): Promise<T> {
        this.#active += 1;
        try {
            return await run();
        } finally {
            this.#active -= 1;
            if (this.#pending.length > 0) {
                this.#drain();
            }
        }
    }
}
