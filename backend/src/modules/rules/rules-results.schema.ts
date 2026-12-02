/**
 * POST /v1/rules/results: the final text a client checked with the rules ON THE DEVICE, with the
 * rule results (owner decision 2026-12-02). Contract: shared/basic-check/rules-upload.ts.
 *
 * Bounded so one request stays small: RULES_RESULTS_LIMITS. Each text has the grammar check's limit
 * (5,000 characters, trimmed) and the router adds the plan's characters-per-request limit. Short
 * codes only outside `text`, `original`, `replacement` and `options`, so nothing else can carry text.
 */
import { z } from 'zod';
import { languageField } from '../../utils/language-names';
import { sentTextField } from '../grammar/grammar.schema';

export const RULES_RESULTS_LIMITS = {
  maxItems: 20,
  maxFixes: 200,
  maxTextChars: 5000,
  /** A fix's original / replacement / option (a fix is a word or a short phrase). */
  maxFixChars: 500,
  maxOptions: 10,
  /** Whole body: 20 texts of 5,000 characters of Tibetan (3 bytes each) plus their fixes. */
  maxBodyBytes: 512 * 1024,
} as const;

const CODE = /^[A-Za-z0-9_.:+-]{1,64}$/;
const code = (max = 64) => z.string().max(max).regex(CODE, 'must be a short code');

export const RULES_PLATFORMS = ['web', 'extension', 'desktop', 'android', 'ios'] as const;
export const RULES_TRIGGERS = ['idle', 'blur', 'ai_check', 'accept', 'close'] as const;

const fixSchema = z
  .object({
    start: z.number().int().min(0),
    end: z.number().int().min(0),
    original: z.string().max(RULES_RESULTS_LIMITS.maxFixChars),
    replacement: z.string().max(RULES_RESULTS_LIMITS.maxFixChars),
    ruleId: code().nullable(),
    errorType: code(40),
    kind: z.enum(['fix', 'flag']),
    options: z.array(z.string().max(RULES_RESULTS_LIMITS.maxFixChars)).max(RULES_RESULTS_LIMITS.maxOptions).optional(),
  })
  .strict();

const itemSchema = z
  .object({
    // Not trimmed: the fixes' offsets index the text exactly as sent.
    text: sentTextField(RULES_RESULTS_LIMITS.maxTextChars, `text must not exceed ${RULES_RESULTS_LIMITS.maxTextChars} characters`),
    language: languageField({ allowAuto: false }),
    engine: code(40),
    engineVersion: z.string().max(40).regex(/^[A-Za-z0-9_.+-]{1,40}$/).optional(),
    /** The client's opaque id for the field or document; never a URL or a name. */
    fieldId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
    trigger: z.enum(RULES_TRIGGERS),
    fixes: z.array(fixSchema).max(RULES_RESULTS_LIMITS.maxFixes),
  })
  .strict()
  .superRefine((item, ctx) => {
    item.fixes.forEach((f, i) => {
      if (f.end < f.start || f.end > item.text.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fixes', i], message: 'fix must have 0 <= start <= end <= text length (UTF-16)' });
      }
    });
  });

export const rulesResultsSchema = z
  .object({
    platform: z.enum(RULES_PLATFORMS),
    appVersion: z.string().max(30).regex(/^[A-Za-z0-9_.+-]{1,30}$/).optional(),
    items: z.array(itemSchema).min(1).max(RULES_RESULTS_LIMITS.maxItems),
  })
  .strict();

export type RulesResultsBatch = z.infer<typeof rulesResultsSchema>;
export type RulesResultItem = RulesResultsBatch['items'][number];
