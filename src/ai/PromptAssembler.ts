// src/ai/PromptAssembler.ts
//
// Bounded, provenance-preserving prompt assembly (ADR-003 §5, RFC-010 §3).

import { checkPromptSafety, scrubWithReport } from './safety.ts';
import type { AiPromptMessage } from './types.ts';

export const EPISTEMIC_LABELS = ['Observed', 'Inferred', 'Hypothesis', 'Recommendation'] as const;
export type EpistemicLabel = (typeof EPISTEMIC_LABELS)[number];

export interface PromptContextSection {
    id?: string;
    label: EpistemicLabel;
    source: string;
    content: string;
    priority?: number;
}

export interface PromptBudgetOptions {
    maxChars?: number;
    maxTokens?: number;
    scrubSecrets?: boolean;
}

export interface PromptAssemblyInput {
    purpose: string;
    systemInstruction?: string;
    userPrompt: string;
    sections?: readonly PromptContextSection[];
    budget?: PromptBudgetOptions;
}

export interface PromptProvenanceEntry {
    id: string;
    label: EpistemicLabel;
    source: string;
    originalChars: number;
    includedChars: number;
    truncated: boolean;
    redacted: boolean;
    safetyFlags: string[];
}

export interface AssembledPrompt {
    purpose: string;
    messages: AiPromptMessage[];
    provenance: PromptProvenanceEntry[];
    citations: string[];
    totalChars: number;
    estimatedTokens: number;
    maxChars: number;
    maxTokens: number;
    truncated: boolean;
    redacted: boolean;
    safetyWarnings: string[];
}

const DEFAULT_MAX_CHARS = 8000;
const CHARS_PER_TOKEN = 4;
const DEFAULT_SYSTEM_DIRECTIVE =
    'ADR-003 advisory context: distinguish [Observed], [Inferred], [Hypothesis], and [Recommendation]; human retains final authority';

function resolveBudget(defaults: PromptBudgetOptions, override?: PromptBudgetOptions): { maxChars: number; maxTokens: number; scrubSecrets: boolean } {
    const rawChars = override?.maxChars ?? defaults.maxChars;
    const rawTokens = override?.maxTokens ?? defaults.maxTokens;
    const scrubSecrets = override?.scrubSecrets ?? defaults.scrubSecrets ?? true;

    let maxChars: number;
    if (rawChars !== undefined && rawTokens !== undefined) {
        maxChars = Math.min(rawChars, rawTokens * CHARS_PER_TOKEN);
    } else if (rawChars !== undefined) {
        maxChars = rawChars;
    } else if (rawTokens !== undefined) {
        maxChars = rawTokens * CHARS_PER_TOKEN;
    } else {
        maxChars = DEFAULT_MAX_CHARS;
    }

    const boundedChars = Math.max(120, Math.floor(maxChars));
    return {
        maxChars: boundedChars,
        maxTokens: Math.max(30, Math.floor(boundedChars / CHARS_PER_TOKEN)),
        scrubSecrets
    };
}

function fitToBudget(text: string, limit: number): { text: string; truncated: boolean } {
    if (limit <= 0) return { text: '', truncated: text.length > 0 };
    if (text.length <= limit) return { text, truncated: false };
    if (limit <= 14) return { text: text.slice(0, limit), truncated: true };
    return { text: `${text.slice(0, limit - 14).trimEnd()} [truncated]`, truncated: true };
}

export class PromptAssembler {
    readonly #defaults: PromptBudgetOptions;

    constructor(defaults: PromptBudgetOptions = {}) {
        this.#defaults = { ...defaults };
    }

    assemble(input: PromptAssemblyInput): AssembledPrompt {
        const budget = resolveBudget(this.#defaults, input.budget);
        const safetyWarnings = new Set<string>();
        let redacted = false;
        let truncated = false;

        const clean = (raw: string): { text: string; didRedact: boolean; flags: string[] } => {
            const scrubbed = budget.scrubSecrets
                ? scrubWithReport(raw)
                : { text: raw, redacted: false, redactionCount: 0, categories: [] };
            const safety = checkPromptSafety(scrubbed.text);
            if (scrubbed.redacted) redacted = true;
            for (const f of safety.flags) safetyWarnings.add(f);
            return { text: safety.sanitized.trim(), didRedact: scrubbed.redacted, flags: safety.flags };
        };

        const sysClean = clean(input.systemInstruction ?? DEFAULT_SYSTEM_DIRECTIVE);
        const userClean = clean(input.userPrompt);

        const sysFitted = fitToBudget(sysClean.text, Math.floor(budget.maxChars * 0.35));
        if (sysFitted.truncated) truncated = true;

        const minUserBudget = Math.min(userClean.text.length, Math.floor(budget.maxChars * 0.35));
        let remaining = Math.max(0, budget.maxChars - sysFitted.text.length - minUserBudget);

        const indexed = (input.sections ?? []).map((sec, idx) => ({ sec, idx }));
        indexed.sort((a, b) => (b.sec.priority ?? 0) - (a.sec.priority ?? 0) || a.idx - b.idx);

        const provenance: PromptProvenanceEntry[] = [];
        const contextMessages: Array<{ idx: number; msg: AiPromptMessage }> = [];
        const citations: string[] = [];

        for (const { sec, idx } of indexed) {
            const id = sec.id?.trim() || `sec-${idx}`;
            const cleaned = clean(sec.content);
            const prefix = `[${sec.label}] (${sec.source}): `;
            const fullLine = `${prefix}${cleaned.text}`;
            const originalChars = fullLine.length;

            if (remaining <= prefix.length + 16) {
                truncated = true;
                provenance.push({
                    id,
                    label: sec.label,
                    source: sec.source,
                    originalChars,
                    includedChars: 0,
                    truncated: true,
                    redacted: cleaned.didRedact,
                    safetyFlags: cleaned.flags
                });
                continue;
            }

            const fitted = fitToBudget(fullLine, remaining);
            if (fitted.truncated) truncated = true;
            remaining -= fitted.text.length;

            contextMessages.push({ idx, msg: { role: 'context', content: fitted.text } });
            citations.push(`${sec.label}:${sec.source}`);
            provenance.push({
                id,
                label: sec.label,
                source: sec.source,
                originalChars,
                includedChars: fitted.text.length,
                truncated: fitted.truncated,
                redacted: cleaned.didRedact,
                safetyFlags: cleaned.flags
            });
        }

        // Preserve logical caller section order in emitted messages while keeping priority-based budget allocation.
        contextMessages.sort((a, b) => a.idx - b.idx);

        const userBudget = Math.max(0, budget.maxChars - sysFitted.text.length - contextMessages.reduce((s, m) => s + m.msg.content.length, 0));
        const userFitted = fitToBudget(userClean.text, userBudget);
        if (userFitted.truncated) truncated = true;

        const messages: AiPromptMessage[] = [
            { role: 'system', content: sysFitted.text },
            ...contextMessages.map(entry => entry.msg),
            { role: 'user', content: userFitted.text }
        ];

        const totalChars = messages.reduce((sum, m) => sum + m.content.length, 0);
        return {
            purpose: input.purpose,
            messages,
            provenance,
            citations,
            totalChars,
            estimatedTokens: Math.ceil(totalChars / CHARS_PER_TOKEN),
            maxChars: budget.maxChars,
            maxTokens: budget.maxTokens,
            truncated,
            redacted,
            safetyWarnings: [...safetyWarnings]
        };
    }
}
