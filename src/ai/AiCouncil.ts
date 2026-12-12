// src/ai/AiCouncil.ts
//
// Multi-perspective AI Council (Strategist, Skeptic, AgencyGuardian) running over
// the active AiProvider and PromptAssembler (ADR-003 §5, RFC-010 §3).

import { PromptAssembler } from './PromptAssembler.ts';
import type { PromptBudgetOptions, PromptContextSection, PromptProvenanceEntry } from './PromptAssembler.ts';
import { scrubSensitiveText } from './safety.ts';
import type { AiProvider } from './types.ts';

export const COUNCIL_VOICES = ['Strategist', 'Skeptic', 'AgencyGuardian'] as const;
export type CouncilVoice = (typeof COUNCIL_VOICES)[number];

export interface CouncilDeliberationInput {
    topic: string;
    purpose?: string;
    sections: readonly PromptContextSection[];
    budget?: PromptBudgetOptions;
}

export interface CouncilVoiceStance {
    voice: CouncilVoice;
    stance: string;
    summary: string;
    confidence: number;
    providerId: string;
    fallbackUsed: boolean;
}

export interface CouncilDeliberationResult {
    topic: string;
    advisory: true;
    voices: CouncilVoiceStance[];
    observedFacts: string[];
    recommendations: string[];
    conflictsAndRisks: string[];
    verdict: string;
    confidence: number;
    provenance: PromptProvenanceEntry[];
    safetyWarnings: string[];
    generatedAt: number;
}

const VOICE_LENSES: Readonly<Record<CouncilVoice, { stance: string; prompt: string }>> = {
    Strategist: {
        stance: 'High-leverage options, mission alignment, and explicit tradeoffs',
        prompt: 'Evaluate strategic options, reversibility, and alignment with long-term goals'
    },
    Skeptic: {
        stance: 'Failure modes, falsifiability, missing evidence, and resource risk',
        prompt: 'Challenge assumptions, surface counter-evidence, and identify execution or resource risks'
    },
    AgencyGuardian: {
        stance: 'ADR-003 human agency preservation, attention protection, and non-automation',
        prompt: 'Ensure human decision authority remains intact and avoid cognitive offloading'
    }
};

export class AiCouncil {
    readonly #getProvider: () => AiProvider;
    readonly #assembler: PromptAssembler;

    constructor(providerOrGetter: AiProvider | (() => AiProvider), assembler: PromptAssembler = new PromptAssembler()) {
        this.#getProvider = typeof providerOrGetter === 'function' ? providerOrGetter : () => providerOrGetter;
        this.#assembler = assembler;
    }

    async deliberate(input: CouncilDeliberationInput): Promise<CouncilDeliberationResult> {
        const provider = this.#getProvider();
        const assembled = this.#assembler.assemble({
            purpose: input.purpose ?? 'council-deliberation',
            userPrompt: input.topic,
            sections: input.sections,
            budget: input.budget
        });

        const contextMsgs = assembled.messages.filter(m => m.role === 'context');
        const systemContent = assembled.messages[0]?.content ?? '';

        const voiceResponses = await Promise.all(
            COUNCIL_VOICES.map(async voice => {
                const lens = VOICE_LENSES[voice];
                const resp = await provider.complete({
                    purpose: `council:${voice}:${assembled.purpose}`,
                    messages: [
                        { role: 'system', content: `[${voice}] ${lens.stance} | ${systemContent}` },
                        ...contextMsgs,
                        { role: 'user', content: `${lens.prompt} for topic "${scrubSensitiveText(input.topic)}"` }
                    ],
                    maxTokens: assembled.maxTokens
                });
                return {
                    voice,
                    stance: lens.stance,
                    summary: resp.output,
                    confidence: resp.confidence,
                    providerId: resp.providerId,
                    fallbackUsed: Boolean(resp.metadata?.fallbackUsed)
                } satisfies CouncilVoiceStance;
            })
        );

        const observedFacts = input.sections
            .filter(s => s.label === 'Observed')
            .map(s => `[Observed] (${s.source}): ${scrubSensitiveText(s.content.trim())}`);

        const recommendationInputs = input.sections
            .filter(s => s.label === 'Recommendation')
            .map(s => `[Recommendation] (${s.source}): ${scrubSensitiveText(s.content.trim())}`);

        const strategist = voiceResponses.find(v => v.voice === 'Strategist');
        const skeptic = voiceResponses.find(v => v.voice === 'Skeptic');
        const guardian = voiceResponses.find(v => v.voice === 'AgencyGuardian');

        const recommendations = [
            ...recommendationInputs,
            `[Recommendation] Review Strategist options against Skeptic risks while retaining final human decision authority: ${strategist?.summary ?? input.topic}`,
            `[Recommendation] Preserve human agency boundary (${guardian?.stance ?? 'ADR-003'}) before committing any state change.`
        ];

        const conflictsAndRisks: string[] = [];
        if (skeptic) conflictsAndRisks.push(`Skeptic critique: ${skeptic.summary}`);
        if (guardian) conflictsAndRisks.push(`Agency boundary: ${guardian.summary}`);
        if (observedFacts.length === 0) {
            conflictsAndRisks.push('Evidence gap: no [Observed] sections were provided.');
        }
        if (assembled.truncated) {
            conflictsAndRisks.push('Context budget truncation occurred during prompt assembly.');
        }
        if (assembled.safetyWarnings.length > 0) {
            conflictsAndRisks.push(`Prompt safety markers neutralized: ${assembled.safetyWarnings.join(', ')}`);
        }

        const rawMean =
            voiceResponses.reduce((sum, v) => sum + (Number.isFinite(v.confidence) ? v.confidence : 0.4), 0) /
            voiceResponses.length;
        const evidencePenalty = observedFacts.length === 0 ? 0.15 : 0;
        const truncationPenalty = assembled.truncated ? 0.05 : 0;
        const confidence = Math.round(Math.min(0.92, Math.max(0.15, rawMean - evidencePenalty - truncationPenalty)) * 1000) / 1000;

        const observedBlock =
            observedFacts.length > 0
                ? observedFacts.join('\n')
                : '[Observed] (none): No direct empirical observations supplied.';
        const recommendationBlock = recommendations.join('\n');

        const verdict = [
            `Advisory Council Verdict (${scrubSensitiveText(input.topic)}):`,
            observedBlock,
            recommendationBlock
        ].join('\n');

        return {
            topic: scrubSensitiveText(input.topic),
            advisory: true,
            voices: voiceResponses,
            observedFacts,
            recommendations,
            conflictsAndRisks,
            verdict,
            confidence,
            provenance: assembled.provenance,
            safetyWarnings: assembled.safetyWarnings,
            generatedAt: Date.now()
        };
    }
}
