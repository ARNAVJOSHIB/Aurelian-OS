// src/kernel/registry/LocalServiceRegistry.ts

import type { PlatformService, ServiceId, ServiceRegistry } from '../interfaces/index.ts';
import { KeyedRegistry } from './KeyedRegistry.ts';

export class LocalServiceRegistry implements ServiceRegistry {
    readonly #store: KeyedRegistry<PlatformService>;

    constructor(onUnregister?: (id: ServiceId) => void) {
        this.#store = new KeyedRegistry<PlatformService>('Service', onUnregister);
    }

    register(service: PlatformService): void {
        this.#store.register(service);
    }

    unregister(id: ServiceId): boolean {
        return this.#store.unregister(id);
    }

    getService(id: ServiceId): PlatformService | undefined {
        return this.#store.get(id);
    }

    getAllServices(): PlatformService[] {
        return this.#store.getAll();
    }

    has(id: ServiceId): boolean {
        return this.#store.has(id);
    }

    get size(): number {
        return this.#store.size;
    }
}
