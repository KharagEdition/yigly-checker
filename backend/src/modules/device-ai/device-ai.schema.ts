/**
 * POST /v1/device-ai/results: a text a signed-in client checked with an AI model ON THE DEVICE (today
 * the web editor with Chrome's built-in Gemini Nano, Prompt API), with the model's answer. Stored like
 * the server's own AI checks so the on-device model can be measured and, with consent, used for
 * training (docs/engineering/DEVICE-AI-RESULTS.md). Contract for clients: same file's types.
 *
 * Bounded so one request stays small: DEVICE_AI_LIMITS. Each text has the grammar check's limit (5,000
 * characters) and the router adds the plan's characters-per-request limit. Short codes only outside
 * `text`, `fixedText`, `original` and `replacement`, so nothing else can carry text.
 */
import { z } from 'zod';
import { languageField } from '../../utils/language-names';
import { sentTextField } from '../grammar/grammar.schema';
import { RULES_PLATFORMS } from '../rules/rules-results.schema';

export const DEVICE_AI_LIMITS = {
  maxItems: 20,
  maxCorrections: 200,
  maxTextChars: 5000,
  /** The model's corrected text: the input plus its fixes, so a little longer at most. */
  maxFixedChars: 6000,
  /** A correction's original / replacement (a word or a short phrase). */
  maxFixChars: 500,
  /** A check queued while offline is sent within this long, or dropped by the client. */
  maxAgeMs: 7 * 24 * 60 * 60 * 1000,
  /** Whole body: 20 texts of 5,000 characters, the corrected text and the fixes. */
  maxBodyBytes: 768 * 1024,
} as const;

const CODE = /^[A-Za-z0-9_.:+-]{1,64}$/;
const code = (max = 64) => z.string().max(max).regex(CODE, 'must be a short code');

/**
 * The on-device models and ways of calling them that clients may report. A closed list, so a row can
 * never claim to come from another model (the answer is still client data: see the router).
 */
export const DEVICE_AI_MODELS = ['gemini-nano'] as const;
export const DEVICE_AI_ENGINES = ['chrome-prompt-api', 'chrome-proofreader-api'] as const;

export const DEVICE_AI_TRIGGERS = ['pause', 'button', 'leave', 'open'] as const;

const correctionSchema = z
  .object({
    start: z.number().int().min(0),
    end: z.number().int().min(0),
    original: z.string().max(DEVICE_AI_LIMITS.maxFixChars),
    replacement: z.string().max(DEVICE_AI_LIMITS.maxFixChars),
    errorType: code(40),
  })
  .strict();

const itemSchema = z
  .object({
    // Not trimmed: the corrections' offsets index the text exactly as sent.
    text: sentTextField(DEVICE_AI_LIMITS.maxTextChars, `text must not exceed ${DEVICE_AI_LIMITS.maxTextChars} characters`),
    language: languageField({ allowAuto: false }),
    /** The model, e.g. `gemini-nano`; the way it was called, e.g. `chrome-prompt-api`. */
    model: z.enum(DEVICE_AI_MODELS),
    engine: z.enum(DEVICE_AI_ENGINES),
    /** A version of the prompt the client sent, so answers of different prompts are not mixed. */
    promptVersion: z.string().max(20).regex(/^[A-Za-z0-9_.+-]{1,20}$/).optional(),
    /** The client's opaque id for the field or document; never a URL or a name. */
    fieldId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
    trigger: z.enum(DEVICE_AI_TRIGGERS),
    /** The model's corrected text as it answered (null: no usable answer). */
    fixedText: z.string().max(DEVICE_AI_LIMITS.maxFixedChars).nullable(),
    corrections: z.array(correctionSchema).max(DEVICE_AI_LIMITS.maxCorrections),
    latencyMs: z.number().int().min(0).max(600_000),
    /** When the device ran the check (ISO); a check queued offline arrives later. */
    checkedAt: z.string().datetime(),
  })
  .strict()
  .superRefine((item, ctx) => {
    item.corrections.forEach((c, i) => {
      if (c.end < c.start || c.end > item.text.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['corrections', i], message: 'correction must have 0 <= start <= end <= text length (UTF-16)' });
      }
    });
  });

export const deviceAiResultsSchema = z
  .object({
    platform: z.enum(RULES_PLATFORMS),
    appVersion: z.string().max(30).regex(/^[A-Za-z0-9_.+-]{1,30}$/).optional(),
    items: z.array(itemSchema).min(1).max(DEVICE_AI_LIMITS.maxItems),
  })
  .strict();

export type DeviceAiBatch = z.infer<typeof deviceAiResultsSchema>;
export type DeviceAiItem = DeviceAiBatch['items'][number];
