// src/kernel/event-bus/LocalEventBus.ts

import type { EventBus, Event } from '../interfaces/index.ts';

export class LocalEventBus implements EventBus {
    private subscribers = new Map<string, Array<(event: Event) => void>>();

    subscribe(eventType: string, callback: (event: Event) => void): void {
        if (!this.subscribers.has(eventType)) {
            this.subscribers.set(eventType, []);
        }
        this.subscribers.get(eventType)!.push(callback);
    }

    publish(event: Event): void {
        const callbacks = this.subscribers.get(event.type) || [];
        callbacks.forEach(callback => {
            try {
                callback(event);
            } catch (err) {
                console.error(`Error in event listener for ${event.type}:`, err);
            }
        });
    }
}
