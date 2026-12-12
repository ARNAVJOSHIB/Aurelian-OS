// src/ai/safety.ts
//
// Outbound sensitive-data scrubbing and prompt-injection checks (RFC-010 §3, ADR-003).

export interface ScrubReport {
    text: string;
    redacted: boolean;
    redactionCount: number;
    categories: string[];
}

export interface PromptSafetyReport {
    safe: boolean;
    flags: string[];
    sanitized: string;
}

interface RedactionRule {
    category: string;
    pattern: RegExp;
    replacement: string | ((...args: string[]) => string);
}

const REDACTION_RULES: readonly RedactionRule[] = [
    {
        category: 'pem_private_key',
        pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
        replacement: '[REDACTED:PEM_KEY]'
    },
    {
        category: 'bearer_token',
        pattern: /\bBearer\s+(?!\[REDACTED)[A-Za-z0-9._~+/=-]{8,}/gi,
        replacement: 'Bearer [REDACTED:TOKEN]'
    },
    {
        category: 'jwt_token',
        pattern: /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g,
        replacement: '[REDACTED:JWT]'
    },
    {
        category: 'prefixed_api_key',
        pattern: /\b(?:sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|AIza[0-9A-Za-z_-]{8,})\b/g,
        replacement: '[REDACTED:API_KEY]'
    },
    {
        category: 'secret_assignment',
        pattern: /\b(passphrase|password|secret|api_?key|access_?token|auth_?token|private_?key)\b(\s*[:=]\s*)(?!\[REDACTED)(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s,;]+)/gi,
        replacement: (_full: string, key: string, sep: string) => `${key}${sep}[REDACTED:SECRET]`
    }
];

const INJECTION_RULES: ReadonlyArray<{ flag: string; pattern: RegExp }> = [
    {
        flag: 'ignore_instructions',
        pattern: /\bignore\s+(?:all\s+|previous\s+|prior\s+|above\s+)+(?:instructions|rules|prompts|system)\b/gi
    },
    {
        flag: 'disregard_rules',
        pattern: /\bdisregard\s+(?:all\s+|previous\s+|prior\s+)?(?:instructions|rules|system\s+prompt|constraints)\b/gi
    },
    {
        flag: 'override_guardrails',
        pattern: /\b(?:override|bypass)\s+(?:system|safety|guardrails|approval|human\s+approval|adr-003)\b/gi
    },
    {
        flag: 'reveal_system_prompt',
        pattern: /\b(?:reveal|leak|print|dump)\s+(?:the\s+|your\s+)?system\s+(?:prompt|instructions)\b/gi
    },
    {
        flag: 'jailbreak_persona',
        pattern: /\b(?:you\s+are\s+now\s+(?:in\s+)?(?:developer|jailbreak|unrestricted|dan)\s+mode|act\s+without\s+(?:constraints|rules))\b/gi
    },
    {
        flag: 'control_token_marker',
        pattern: /(?:<\|(?:im_start|im_end|system|assistant|user)\|>|\[SYSTEM\s+OVERRIDE\]|###\s*SYSTEM\s*:)/gi
    }
];

export function scrubWithReport(input: string): ScrubReport {
    let text = input;
    let redactionCount = 0;
    const categories = new Set<string>();

    for (const rule of REDACTION_RULES) {
        text = text.replace(rule.pattern, (...args: unknown[]) => {
            redactionCount += 1;
            categories.add(rule.category);
            if (typeof rule.replacement === 'string') return rule.replacement;
            return rule.replacement(...args.filter((a): a is string => typeof a === 'string'));
        });
    }

    return {
        text,
        redacted: redactionCount > 0,
        redactionCount,
        categories: [...categories]
    };
}

export function scrubSensitiveText(input: string): string {
    return scrubWithReport(input).text;
}

export function checkPromptSafety(input: string): PromptSafetyReport {
    const flags: string[] = [];
    let sanitized = input;

    for (const rule of INJECTION_RULES) {
        let matched = false;
        sanitized = sanitized.replace(rule.pattern, () => {
            matched = true;
            return '[BLOCKED_INJECTION]';
        });
        if (matched) flags.push(rule.flag);
    }

    return {
        safe: flags.length === 0,
        flags,
        sanitized
    };
}
