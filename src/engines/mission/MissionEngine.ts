// src/engines/mission/MissionEngine.ts
// Hierarchical Mission -> Project -> Task Engine (ONT-001, MSS §10, §20, RFC-009 §5).

import { randomUUID } from 'node:crypto';
import { BaseEngine } from '../BaseEngine.ts';
import type { Command, CommandResult, Event } from '../../kernel/interfaces/index.ts';
import {
    ActiveCommitmentsQuery,
    CreateMissionCommand,
    CreateProjectCommand,
    CreateTaskCommand,
    GetMissionHierarchyQuery,
    LIFECYCLE_STATUSES,
    ListMissionsQuery,
    MissionEvents,
    TASK_STATUSES,
    TransitionMissionLifecycleCommand,
    UpdateTaskStatusCommand
} from './types.ts';
import type { EntityLifecycleStatus, Mission, MissionStores, Project, Task } from './types.ts';

const LIFECYCLE_TRANSITIONS: Readonly<Record<EntityLifecycleStatus, readonly EntityLifecycleStatus[]>> = {
    Draft: ['Review', 'Active', 'Archived'],
    Review: ['Approved', 'Draft', 'Archived'],
    Approved: ['Active', 'Deprecated', 'Archived'],
    Active: ['Deprecated', 'Archived'],
    Deprecated: ['Active', 'Archived'],
    Archived: []
};

const LEVELS = ['low', 'medium', 'high'] as const;

const completionPct = (tasks: readonly Task[]): number => {
    const active = tasks.filter(t => t.status !== 'deferred');
    return active.length === 0 ? 0 : Math.round((active.filter(t => t.status === 'completed').length / active.length) * 100);
};

export class MissionEngine extends BaseEngine {
    readonly #missions;
    readonly #projects;
    readonly #tasks;

    constructor(stores: Partial<MissionStores> = {}) {
        super('engine:mission', 'Mission Engine', '1.0.0');
        this.#missions = this.ensureRepo(stores.missions);
        this.#projects = this.ensureRepo(stores.projects);
        this.#tasks = this.ensureRepo(stores.tasks);

        this.handleCommand(CreateMissionCommand, (cmd, raw) => this.#createMission(cmd, raw));
        this.handleCommand(CreateProjectCommand, (cmd, raw) => this.#createProject(cmd, raw));
        this.handleCommand(CreateTaskCommand, (cmd, raw) => this.#createTask(cmd, raw));
        this.handleCommand(UpdateTaskStatusCommand, (cmd, raw) => this.#updateTaskStatus(cmd, raw));
        this.handleCommand(TransitionMissionLifecycleCommand, (cmd, raw) => this.#transitionLifecycle(cmd, raw));

        this.handleQuery(ListMissionsQuery, async () =>
            this.qOk({ missions: (await this.#missions.getAll()).sort((a, b) => b.updatedAt - a.updatedAt) })
        );
        this.handleQuery(GetMissionHierarchyQuery, async (_q, raw) => {
            const [missions, projects, tasks] = await Promise.all([
                this.#missions.getAll(),
                this.#projects.getAll(),
                this.#tasks.getAll()
            ]);
            const missionId = this.optStr(raw, 'missionId');
            const filtered = missionId ? missions.filter(m => m.id === missionId) : missions;
            return this.qOk({
                hierarchy: filtered.map(m => ({
                    mission: m,
                    projects: projects
                        .filter(p => p.missionId === m.id)
                        .map(p => ({ project: p, tasks: tasks.filter(t => t.projectId === p.id) }))
                }))
            });
        });
        this.handleQuery(ActiveCommitmentsQuery, async () =>
            this.qOk({
                tasks: (await this.#tasks.getAll()).filter(t => t.status === 'pending' || t.status === 'in_progress')
            })
        );
    }

    async #createMission(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const title = this.reqStr(raw, 'title');
        const purpose = this.reqStr(raw, 'purpose');
        const now = Date.now();
        const mission: Mission = {
            id: `mis-${randomUUID()}`,
            title,
            purpose,
            horizon: this.optStr(raw, 'horizon') ?? 'quarterly',
            lifecycleStatus: 'Active',
            progress: 0,
            createdAt: now,
            updatedAt: now,
            version: 1
        };
        await this.#missions.save(mission);
        return this.ok(
            [this.makeEvent(MissionEvents.MissionCreated, { missionId: mission.id, title }, command.metadata.correlationId, now)],
            mission
        );
    }

    async #createProject(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const missionId = this.reqStr(raw, 'missionId');
        const mission = await this.#missions.getById(missionId);
        if (!mission) return this.fail(`Mission "${missionId}" not found.`);
        const title = this.reqStr(raw, 'title');

        const now = Date.now();
        const project: Project = {
            id: `prj-${randomUUID()}`,
            missionId: mission.id,
            title,
            outcomeCriterion: this.optStr(raw, 'outcomeCriterion') ?? 'Deliver defined project milestones',
            lifecycleStatus: 'Active',
            progress: 0,
            createdAt: now,
            updatedAt: now,
            version: 1
        };
        await this.#projects.save(project);
        return this.ok(
            [
                this.makeEvent(
                    MissionEvents.ProjectCreated,
                    { projectId: project.id, missionId: mission.id, title },
                    command.metadata.correlationId,
                    now
                )
            ],
            project
        );
    }

    async #createTask(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const projectId = this.reqStr(raw, 'projectId');
        const project = await this.#projects.getById(projectId);
        if (!project) return this.fail(`Project "${projectId}" not found.`);
        const title = this.reqStr(raw, 'title');

        const now = Date.now();
        const task: Task = {
            id: `tsk-${randomUUID()}`,
            projectId: project.id,
            missionId: project.missionId,
            title,
            status: 'pending',
            priority: this.oneOf(raw['priority'], LEVELS, 'priority', 'medium'),
            energyCost: this.oneOf(raw['energyCost'], LEVELS, 'energyCost', 'medium'),
            createdAt: now,
            updatedAt: now,
            version: 1
        };
        await this.#tasks.save(task);
        const progressEvents = await this.#recomputeProgress(project.id, project.missionId, command.metadata.correlationId, now);

        return this.ok(
            [
                this.makeEvent(
                    MissionEvents.TaskCreated,
                    { taskId: task.id, projectId: project.id, missionId: project.missionId, title },
                    command.metadata.correlationId,
                    now
                ),
                ...progressEvents
            ],
            task
        );
    }

    async #updateTaskStatus(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const taskId = this.reqStr(raw, 'taskId');
        const status = this.oneOf(raw['status'], TASK_STATUSES, 'task status');
        const existing = await this.#tasks.getById(taskId);
        if (!existing) return this.fail(`Task "${taskId}" not found.`);

        const now = Date.now();
        const updated: Task = { ...existing, status, updatedAt: now, version: existing.version + 1 };
        if (status === 'completed') updated.completedAt = now;
        else delete updated.completedAt;
        await this.#tasks.save(updated);

        const progressEvents = await this.#recomputeProgress(
            existing.projectId,
            existing.missionId,
            command.metadata.correlationId,
            now
        );

        return this.ok(
            [
                this.makeEvent(
                    MissionEvents.TaskStatusUpdated,
                    {
                        taskId: updated.id,
                        projectId: updated.projectId,
                        missionId: updated.missionId,
                        previousStatus: existing.status,
                        status: updated.status,
                        title: updated.title
                    },
                    command.metadata.correlationId,
                    now
                ),
                ...progressEvents
            ],
            updated
        );
    }

    async #transitionLifecycle(command: Command, raw: Record<string, unknown>): Promise<CommandResult> {
        const missionId = this.reqStr(raw, 'missionId');
        const target = this.oneOf(raw['lifecycleStatus'], LIFECYCLE_STATUSES, 'lifecycle status');
        const mission = await this.#missions.getById(missionId);
        if (!mission) return this.fail(`Mission "${missionId}" not found.`);

        if (!LIFECYCLE_TRANSITIONS[mission.lifecycleStatus].includes(target)) {
            return this.fail(`Illegal lifecycle transition ${mission.lifecycleStatus} -> ${target}.`);
        }

        const now = Date.now();
        const updated: Mission = { ...mission, lifecycleStatus: target, updatedAt: now, version: mission.version + 1 };
        await this.#missions.save(updated);

        return this.ok(
            [
                this.makeEvent(
                    MissionEvents.MissionLifecycleChanged,
                    { missionId: updated.id, previous: mission.lifecycleStatus, next: target },
                    command.metadata.correlationId,
                    now
                )
            ],
            updated
        );
    }

    async #recomputeProgress(projectId: string, missionId: string, correlationId: string, now: number): Promise<Event[]> {
        const [allTasks, allProjects, mission] = await Promise.all([
            this.#tasks.getAll(),
            this.#projects.getAll(),
            this.#missions.getById(missionId)
        ]);

        const project = allProjects.find(p => p.id === projectId);
        if (project) {
            const pProgress = completionPct(allTasks.filter(t => t.projectId === projectId));
            if (pProgress !== project.progress) {
                await this.#projects.save({ ...project, progress: pProgress, updatedAt: now, version: project.version + 1 });
            }
        }

        if (!mission) return [];
        const mProgress = completionPct(allTasks.filter(t => t.missionId === missionId));
        if (mProgress === mission.progress) return [];

        await this.#missions.save({ ...mission, progress: mProgress, updatedAt: now, version: mission.version + 1 });
        return [
            this.makeEvent(
                MissionEvents.MissionProgressUpdated,
                { missionId, previousProgress: mission.progress, progress: mProgress },
                correlationId,
                now
            )
        ];
    }
}
