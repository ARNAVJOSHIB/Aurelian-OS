// src/engines/reflection/ReflectionEngine.ts
// Structured Outcome Reflection Engine (RFC-009 §6, MSS Principle 5).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult } from '../../kernel/interfaces/index.ts';
import {
    ListReflectionsQuery,
    PromoteLessonToKnowledgeCommand,
    RecordReflectionCommand,
    REFLECTION_PERIODS,
    ReflectionEvents,
    ReflectionSummaryQuery
} from './types.ts';
import type { Reflection, ReflectionStores } from './types.ts';

export class ReflectionEngine extends BaseEngine {
    readonly #reflections;

    constructor(stores: Partial<ReflectionStores> = {}) {
        super('engine:reflection', 'Reflection Engine', '1.0.0');
        this.#reflections = this.ensureRepo(stores.reflections);

        this.handleCommand(RecordReflectionCommand, (cmd, raw) => this.#recordReflection(cmd, raw));
        this.handleCommand(PromoteLessonToKnowledgeCommand, (cmd, raw) => this.#promoteLesson(cmd, raw));

        this.handleQuery(ListReflectionsQuery, async () =>
            this.qOk({ reflections: await this.#listSorted() })
        );
        this.handleQuery(ReflectionSummaryQuery, async () => {
            const all = await this.#listSorted();
            return this.qOk({
                totalReflections: all.length,
                totalLessons: all.reduce((sum, r) => sum + r.lessons.length, 0),
                promotedLessons: all.reduce((sum, r) => sum + r.promotedLessonIndexes.length, 0),
                latestReflectionAt: all[0]?.createdAt ?? null
            });
        });
    }

    async #listSorted(): Promise<Reflection[]> {
        return (await this.#reflections.getAll()).sort((a, b) => b.createdAt - a.createdAt);
    }

    async #recordReflection(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const period = this.oneOf(raw['period'], REFLECTION_PERIODS, 'period', 'session');
        const subjectTitle = this.reqStr(raw, 'subjectTitle');
        const expectedOutcome = this.reqStr(raw, 'expectedOutcome');
        const actualOutcome = this.reqStr(raw, 'actualOutcome');
        const lessons = this.trimTags(raw['lessons']);
        const subjectId = this.optStr(raw, 'subjectId');
        const missionId = this.optStr(raw, 'missionId');

        const now = Date.now();
        const reflection: Reflection = {
            id: `ref-${randomUUID()}`,
            period,
            subjectTitle,
            expectedOutcome,
            actualOutcome,
            lessons,
            promotedLessonIndexes: [],
            createdAt: now,
            updatedAt: now,
            version: 1,
            ...(subjectId ? { subjectId } : {}),
            ...(missionId ? { missionId } : {})
        };

        await this.#reflections.save(reflection);
        return this.ok(
            [
                this.makeEvent(
                    ReflectionEvents.ReflectionRecorded,
                    { reflectionId: reflection.id, period, subjectTitle, lessonCount: lessons.length },
                    command.metadata.correlationId,
                    now
                )
            ],
            reflection
        );
    }

    async #promoteLesson(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const reflectionId = this.reqStr(raw, 'reflectionId');
        const idx = raw['lessonIndex'];
        if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0) {
            return this.fail('PromoteLessonToKnowledge requires non-negative integer lessonIndex.');
        }

        const reflection = await this.#reflections.getById(reflectionId);
        if (!reflection) return this.fail(`Reflection "${reflectionId}" not found.`);

        const lesson = reflection.lessons[idx];
        if (lesson === undefined) return this.fail(`Lesson index ${idx} out of bounds.`);
        if (reflection.promotedLessonIndexes.includes(idx)) {
            return this.fail(`Lesson index ${idx} was already promoted.`);
        }

        const now = Date.now();
        const updated: Reflection = {
            ...reflection,
            promotedLessonIndexes: [...reflection.promotedLessonIndexes, idx],
            updatedAt: now,
            version: reflection.version + 1
        };
        await this.#reflections.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    ReflectionEvents.LessonPromotionRequested,
                    {
                        reflectionId: updated.id,
                        lessonIndex: idx,
                        title: `Lesson: ${updated.subjectTitle}`,
                        content: lesson,
                        tags: ['reflection', updated.period]
                    },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }
}
