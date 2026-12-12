// src/engines/learning/LearningEngine.ts
// Deliberate practice, spaced-recall review, and mastery tracking engine (RFC-010 §2).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import type { IRepository } from '../../storage/IRepository.ts';

export const AddLearningTopicCommand = 'AddLearningTopic';
export const RecordPracticeSessionCommand = 'RecordPracticeSession';
export const ReviewRecallItemCommand = 'ReviewRecallItem';
export const LearningProgressQuery = 'LearningProgressQuery';

export const LearningEvents = {
    LearningTopicAdded: 'LearningTopicAdded',
    PracticeSessionRecorded: 'PracticeSessionRecorded',
    RecallReviewed: 'RecallReviewed'
} as const;

export interface LearningTopic {
    id: string;
    title: string;
    domain: string;
    targetMastery: number;
    mastery: number;
    practiceMinutes: number;
    sessionCount: number;
    recallCount: number;
    recallSuccesses: number;
    intervalDays: number;
    easeFactor: number;
    lastPracticedAt: number | null;
    nextReviewAt: number | null;
    tags: string[];
    createdAt: number;
    updatedAt: number;
    version: number;
}

export interface PracticeSession {
    id: string;
    topicId: string;
    durationMinutes: number;
    intensity: number;
    quality: number;
    notes?: string;
    recordedAt: number;
}

export interface RecallReview {
    id: string;
    topicId: string;
    success: boolean;
    latencyMs?: number;
    reviewedAt: number;
}

export interface LearningStores {
    topics: IRepository<LearningTopic>;
    sessions: IRepository<PracticeSession>;
    reviews: IRepository<RecallReview>;
}

const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const DAY_MS = 86_400_000;

export class LearningEngine extends BaseEngine {
    readonly #topics;
    readonly #sessions;

    constructor(stores: Partial<LearningStores> = {}) {
        super('engine:learning', 'Learning Engine', '1.0.0');
        this.#topics = this.ensureRepo(stores.topics);
        this.#sessions = this.ensureRepo(stores.sessions);

        this.handleCommand(AddLearningTopicCommand, (cmd, raw) => this.#addTopic(cmd, raw));
        this.handleCommand(RecordPracticeSessionCommand, (cmd, raw) => this.#recordPractice(cmd, raw));
        this.handleCommand(ReviewRecallItemCommand, (cmd, raw) => this.#reviewRecall(cmd, raw));
        this.handleQuery(LearningProgressQuery, (_q, raw) => this.#queryProgress(raw));
    }

    async #addTopic(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const title = this.reqStr(raw, 'title');
        const now = Date.now();
        const topic: LearningTopic = {
            id: `topic-${randomUUID()}`,
            title,
            domain: this.optStr(raw, 'domain') ?? 'general',
            targetMastery: this.clamp01(raw['targetMastery'], 0.85),
            mastery: r3(this.clamp01(raw['initialMastery'], 0)),
            practiceMinutes: 0,
            sessionCount: 0,
            recallCount: 0,
            recallSuccesses: 0,
            intervalDays: 1,
            easeFactor: 2.5,
            lastPracticedAt: null,
            nextReviewAt: null,
            tags: this.trimTags(raw['tags']),
            createdAt: now,
            updatedAt: now,
            version: 1
        };
        await this.#topics.save(topic);
        return this.ok(
            [
                this.makeEvent(
                    LearningEvents.LearningTopicAdded,
                    { topicId: topic.id, title: topic.title, domain: topic.domain, mastery: topic.mastery },
                    command.metadata.correlationId,
                    now
                )
            ],
            topic
        );
    }

    async #recordPractice(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const topicId = this.reqStr(raw, 'topicId');
        const duration = raw['durationMinutes'];
        if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
            return this.fail('durationMinutes must be a positive finite number.');
        }
        const topic = await this.#topics.getById(topicId);
        if (!topic) return this.fail(`Learning topic "${topicId}" not found.`);

        const intensity = this.clamp01(raw['intensity'], 0.7);
        const quality = this.clamp01(raw['quality'], 0.7);
        const now = Date.now();
        const gain = Math.min(0.25, (duration / 60) * 0.15 * (0.4 + 0.6 * quality) * (0.5 + 0.5 * intensity));
        const mastery = r3(Math.min(1, topic.mastery + (1 - topic.mastery) * gain));
        const notes = this.optStr(raw, 'notes');

        const session: PracticeSession = {
            id: `prac-${randomUUID()}`,
            topicId,
            durationMinutes: Math.max(1, Math.round(duration)),
            intensity,
            quality,
            recordedAt: now,
            ...(notes ? { notes } : {})
        };
        const updated: LearningTopic = {
            ...topic,
            mastery,
            practiceMinutes: topic.practiceMinutes + session.durationMinutes,
            sessionCount: topic.sessionCount + 1,
            lastPracticedAt: now,
            nextReviewAt: topic.nextReviewAt ?? now + topic.intervalDays * DAY_MS,
            updatedAt: now,
            version: topic.version + 1
        };

        await Promise.all([this.#sessions.save(session), this.#topics.save(updated)]);
        return this.ok(
            [
                this.makeEvent(
                    LearningEvents.PracticeSessionRecorded,
                    { sessionId: session.id, topicId, durationMinutes: session.durationMinutes, mastery },
                    command.metadata.correlationId,
                    now
                )
            ],
            { topic: updated, session }
        );
    }

    async #reviewRecall(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const topicId = this.reqStr(raw, 'topicId');
        const qualityRaw = raw['quality'];
        const recalledRaw = raw['recalled'];
        const quality = typeof qualityRaw === 'number' && Number.isFinite(qualityRaw)
            ? this.clamp01(qualityRaw)
            : typeof recalledRaw === 'boolean'
                ? (recalledRaw ? 0.85 : 0.2)
                : null;
        if (quality === null) return this.fail('ReviewRecallItem requires numeric quality (0..1) or boolean recalled.');

        const topic = await this.#topics.getById(topicId);
        if (!topic) return this.fail(`Learning topic "${topicId}" not found.`);

        const now = Date.now();
        const success = quality >= 0.6;
        const intervalDays = success
            ? topic.recallCount === 0
                ? 1
                : topic.recallCount === 1
                    ? 3
                    : Math.max(1, Math.round(topic.intervalDays * topic.easeFactor))
            : 1;
        const easeFactor = Math.round(Math.max(1.3, topic.easeFactor + (success ? 0.1 - (1 - quality) * 0.4 : -0.2)) * 100) / 100;
        const mastery = success
            ? r3(Math.min(1, topic.mastery + (1 - topic.mastery) * (0.12 + 0.18 * quality)))
            : r3(Math.max(0, topic.mastery * (0.75 + 0.2 * quality)));
        const nextReviewAt = now + intervalDays * DAY_MS;

        const updated: LearningTopic = {
            ...topic,
            mastery,
            recallCount: topic.recallCount + 1,
            recallSuccesses: topic.recallSuccesses + (success ? 1 : 0),
            intervalDays,
            easeFactor,
            nextReviewAt,
            updatedAt: now,
            version: topic.version + 1
        };
        await this.#topics.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    LearningEvents.RecallReviewed,
                    { topicId, quality, success, mastery, intervalDays, nextReviewAt },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #queryProgress(raw: Record<string, unknown>) {
        const topicId = this.optStr(raw, 'topicId');
        const [allTopics, allSessions] = await Promise.all([this.#topics.getAll(), this.#sessions.getAll()]);
        const topics = (topicId ? allTopics.filter(t => t.id === topicId) : allTopics)
            .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
        const sessions = (topicId ? allSessions.filter(s => s.topicId === topicId) : allSessions)
            .sort((a, b) => b.recordedAt - a.recordedAt);

        const totalRecalls = topics.reduce((sum, t) => sum + t.recallCount, 0);
        const totalSuccesses = topics.reduce((sum, t) => sum + t.recallSuccesses, 0);
        const now = Date.now();
        return this.qOk({
            topics,
            totalTopics: topics.length,
            averageMastery: topics.length === 0 ? 0 : r3(topics.reduce((sum, t) => sum + t.mastery, 0) / topics.length),
            totalPracticeMinutes: topics.reduce((sum, t) => sum + t.practiceMinutes, 0),
            totalSessions: sessions.length,
            totalRecallReviews: totalRecalls,
            recallSuccessRate: totalRecalls === 0 ? 0 : r3(totalSuccesses / totalRecalls),
            masteredTopics: topics.filter(t => t.mastery >= t.targetMastery).length,
            dueForReview: topics.filter(t => t.nextReviewAt !== null && t.nextReviewAt <= now).map(t => t.id),
            recentSessions: sessions.slice(0, 10)
        });
    }
}
