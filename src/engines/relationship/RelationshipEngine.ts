// src/engines/relationship/RelationshipEngine.ts
// Trusted human network, interaction cadence, and reciprocity balance engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const UpsertContactCommand = 'UpsertContact';
export const LogRelationshipTouchCommand = 'LogRelationshipTouch';
export const RelationshipNetworkQuery = 'RelationshipNetworkQuery';

export const RelationshipEvents = {
    ContactUpserted: 'ContactUpserted',
    RelationshipTouchLogged: 'RelationshipTouchLogged'
} as const;

export const RELATIONSHIP_TIERS = ['inner_circle', 'trusted', 'collaborator', 'community'] as const;
export type RelationshipTier = (typeof RELATIONSHIP_TIERS)[number];

export const TOUCH_DIRECTIONS = ['given', 'received', 'mutual'] as const;
export type TouchDirection = (typeof TOUCH_DIRECTIONS)[number];

export interface Contact {
    id: string;
    name: string;
    tier: RelationshipTier;
    trustScore: number;
    cadenceDays: number;
    openCommitments: string[];
    tags: string[];
    givenCount: number;
    receivedCount: number;
    reciprocityScore: number;
    touchCount: number;
    lastTouchAt: number | null;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface RelationshipTouch {
    id: string;
    contactId: string;
    direction: TouchDirection;
    summary: string;
    quality: number;
    commitment?: string;
    recordedAt: number;
}

export interface RelationshipStores {
    contacts: IRepository<Contact>;
    touches: IRepository<RelationshipTouch>;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const DAY_MS = 86_400_000;

export class RelationshipEngine extends BaseEngine {
    readonly #contacts;
    readonly #touches;

    constructor(stores: Partial<RelationshipStores> = {}) {
        super('engine:relationship', 'Relationship Engine', '1.0.0');
        this.#contacts = this.ensureRepo(stores.contacts);
        this.#touches = this.ensureRepo(stores.touches);

        this.handleCommand(UpsertContactCommand, (cmd, raw) => this.#upsertContact(cmd, raw));
        this.handleCommand(LogRelationshipTouchCommand, (cmd, raw) => this.#logTouch(cmd, raw));
        this.handleQuery(RelationshipNetworkQuery, () => this.#queryNetwork());
    }

    async #upsertContact(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const name = this.reqStr(raw, 'name');
        const cadenceRaw = raw['cadenceDays'];
        if (cadenceRaw !== undefined && (typeof cadenceRaw !== 'number' || !Number.isInteger(cadenceRaw) || cadenceRaw < 1)) {
            return this.fail('cadenceDays must be a positive integer.');
        }
        const id = this.optStr(raw, 'id') ?? this.optStr(raw, 'contactId') ?? `contact-${randomUUID()}`;
        const existing = await this.#contacts.getById(id);
        const now = Date.now();

        const contact: Contact = {
            id,
            name,
            tier: this.oneOf(raw['tier'], RELATIONSHIP_TIERS, 'tier', existing?.tier ?? 'trusted'),
            trustScore: r3(this.clamp01(raw['trustScore'], existing?.trustScore ?? 0.7)),
            cadenceDays: cadenceRaw ?? existing?.cadenceDays ?? 14,
            openCommitments: raw['openCommitments'] !== undefined ? this.trimTags(raw['openCommitments']) : (existing?.openCommitments ?? []),
            tags: raw['tags'] !== undefined ? this.trimTags(raw['tags']) : (existing?.tags ?? []),
            givenCount: existing?.givenCount ?? 0,
            receivedCount: existing?.receivedCount ?? 0,
            reciprocityScore: existing?.reciprocityScore ?? 0.5,
            touchCount: existing?.touchCount ?? 0,
            lastTouchAt: existing?.lastTouchAt ?? null,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            version: (existing?.version ?? 0) + 1
        };
        await this.#contacts.save(contact);

        return this.ok(
            [
                this.makeEvent(
                    RelationshipEvents.ContactUpserted,
                    { contactId: contact.id, name: contact.name, tier: contact.tier, created: existing === null },
                    command.metadata.correlationId,
                    now
                )
            ],
            contact
        );
    }

    async #logTouch(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const contactId = this.reqStr(raw, 'contactId');
        const summary = this.reqStr(raw, 'summary');
        const contact = await this.#contacts.getById(contactId);
        if (!contact) return this.fail(`Contact "${contactId}" not found.`);

        const direction = this.oneOf(raw['direction'], TOUCH_DIRECTIONS, 'direction', 'mutual');
        const quality = this.clamp01(raw['quality'], 0.8);
        const commitment = this.optStr(raw, 'commitment');
        const fulfilled = this.optStr(raw, 'fulfilledCommitment');
        const now = Date.now();

        const givenCount = contact.givenCount + (direction === 'given' || direction === 'mutual' ? 1 : 0);
        const receivedCount = contact.receivedCount + (direction === 'received' || direction === 'mutual' ? 1 : 0);
        const total = givenCount + receivedCount;
        const reciprocityScore = total === 0 ? 0.5 : r3(1 - Math.abs(givenCount - receivedCount) / total);
        const trustScore = r3(this.clamp01(contact.trustScore * 0.8 + quality * 0.2));

        let openCommitments = fulfilled
            ? contact.openCommitments.filter(c => c.toLowerCase() !== fulfilled.toLowerCase())
            : [...contact.openCommitments];
        if (commitment && !openCommitments.includes(commitment)) {
            openCommitments = [...openCommitments, commitment];
        }

        const touch: RelationshipTouch = {
            id: `touch-${randomUUID()}`,
            contactId,
            direction,
            summary,
            quality,
            recordedAt: now,
            ...(commitment ? { commitment } : {})
        };
        const updated: Contact = {
            ...contact,
            givenCount,
            receivedCount,
            reciprocityScore,
            trustScore,
            openCommitments,
            touchCount: contact.touchCount + 1,
            lastTouchAt: now,
            updatedAt: now,
            version: contact.version + 1
        };

        await Promise.all([this.#touches.save(touch), this.#contacts.save(updated)]);
        return this.ok(
            [
                this.makeEvent(
                    RelationshipEvents.RelationshipTouchLogged,
                    { touchId: touch.id, contactId, direction, reciprocityScore, trustScore, openCommitments: openCommitments.length },
                    command.metadata.correlationId,
                    now
                )
            ],
            { contact: updated, touch }
        );
    }

    async #queryNetwork() {
        const [contacts, touches] = await Promise.all([this.#contacts.getAll(), this.#touches.getAll()]);
        contacts.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
        touches.sort((a, b) => b.recordedAt - a.recordedAt);

        const now = Date.now();
        const overdueContacts = contacts
            .filter(c => c.lastTouchAt === null || now - c.lastTouchAt > c.cadenceDays * DAY_MS)
            .map(c => c.id);

        return this.qOk({
            contacts,
            totalContacts: contacts.length,
            averageTrust: contacts.length === 0 ? 0 : r3(contacts.reduce((s, c) => s + c.trustScore, 0) / contacts.length),
            averageReciprocity: contacts.length === 0 ? 0 : r3(contacts.reduce((s, c) => s + c.reciprocityScore, 0) / contacts.length),
            overdueContacts,
            openCommitmentCount: contacts.reduce((s, c) => s + c.openCommitments.length, 0),
            recentTouches: touches.slice(0, 15)
        });
    }
}
