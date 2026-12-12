// src/kernel/validation/envelope.ts
// Runtime structural validation of Command, Query, and Event envelopes (RM-001 §4, RFC-001 §7).

import { CommandPriorities } from '../interfaces/index.ts';
import type { Command, Event, Query } from '../interfaces/index.ts';

export const VALID_PRIORITIES = new Set<string>(Object.values(CommandPriorities));

export class ValidationError extends Error {
    readonly problems: readonly string[];

    constructor(subject: string, problems: readonly string[]) {
        super(`Invalid ${subject}: ${problems.join('; ')}`);
        this.name = 'ValidationError';
        this.problems = problems;
    }
}

export const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
export const isTimestamp = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

function collectMetadataProblems(metadata: unknown, prefix: string): string[] {
    if (!isPlainObject(metadata)) return [`${prefix} must be an object`];
    const problems: string[] = [];
    if (!isNonEmptyString(metadata['correlationId'])) problems.push(`${prefix}.correlationId must be a non-empty string`);
    if (!isNonEmptyString(metadata['source'])) problems.push(`${prefix}.source must be a non-empty string`);
    if (!isTimestamp(metadata['createdAt'])) problems.push(`${prefix}.createdAt must be a non-negative finite number`);
    if (metadata['causationId'] !== undefined && !isNonEmptyString(metadata['causationId'])) {
        problems.push(`${prefix}.causationId, when present, must be a non-empty string`);
    }
    if (metadata['priority'] !== undefined && (typeof metadata['priority'] !== 'string' || !VALID_PRIORITIES.has(metadata['priority']))) {
        problems.push(`${prefix}.priority, when present, must be one of: ${[...VALID_PRIORITIES].join(', ')}`);
    }
    return problems;
}

function validateEnvelope(value: unknown, kind: 'command' | 'query'): readonly string[] {
    if (!isPlainObject(value)) return [`${kind} must be an object`];
    const problems: string[] = [];
    if (!isNonEmptyString(value['id'])) problems.push('id must be a non-empty string');
    if (!isNonEmptyString(value['type'])) problems.push('type must be a non-empty string');
    problems.push(...collectMetadataProblems(value['metadata'], 'metadata'));
    return problems;
}

export const validateCommand = (command: unknown): readonly string[] => validateEnvelope(command, 'command');
export const validateQuery = (query: unknown): readonly string[] => validateEnvelope(query, 'query');

export function validateEvent(event: unknown): readonly string[] {
    if (!isPlainObject(event)) return ['event must be an object'];
    const problems: string[] = [];
    if (!isNonEmptyString(event['id'])) problems.push('id must be a non-empty string');
    if (!isNonEmptyString(event['type'])) problems.push('type must be a non-empty string');
    if (!isTimestamp(event['timestamp'])) problems.push('timestamp must be a non-negative finite number');
    if (event['correlationId'] !== undefined && !isNonEmptyString(event['correlationId'])) {
        problems.push('correlationId, when present, must be a non-empty string');
    }
    return problems;
}

export function assertValidCommand(command: unknown): asserts command is Command {
    const problems = validateCommand(command);
    if (problems.length > 0) throw new ValidationError('command', problems);
}

export function assertValidQuery(query: unknown): asserts query is Query {
    const problems = validateQuery(query);
    if (problems.length > 0) throw new ValidationError('query', problems);
}

export function assertValidEvent(event: unknown): asserts event is Event {
    const problems = validateEvent(event);
    if (problems.length > 0) throw new ValidationError('event', problems);
}
