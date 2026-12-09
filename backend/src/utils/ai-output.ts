/**
 * The shape each task's model reply must have before we use it or cache it.
 *
 * A model reply is untrusted input: a provider hiccup, or an instruction hidden in the user's own
 * text, can return JSON of any shape. Without these checks `{"fixed_text": ""}` became one
 * correction that deletes the whole text, and a non-string `fixed_text` broke the typed clients
 * for six hours through the cache (security audit 2026-11-04, BE-11).
 *
 * parseAiJson runs the schema, so a reply that fails it is AI_INVALID_RESPONSE: inside the model
 * chain it counts as a rejected reply (the next model gets a turn, within MAX_REJECTED_REPLIES),
 * and since nothing is returned, nothing is cached.
 */
import { z } from 'zod';

/** Upper bound for a rewrite of `inputLength` characters: room for "longer" tones and scripts. */
export function maxRewriteLength(inputLength: number): number {
  return inputLength * 3 + 300;
}

/**
 * Upper bound for a translation of `inputLength` characters. Wider than a rewrite: English runs
 * about 4 characters per Chinese or Japanese character.
 */
export function maxTranslationLength(inputLength: number): number {
  return inputLength * 6 + 500;
}

/** Inputs shorter than this may be shortened by more than two thirds (e.g. "teh teh" -> "the"). */
const MIN_LENGTH_FOR_RATIO_CHECK = 20;

/** The most versions a tone request may ask for (tone.schema.ts). */
const MAX_TONE_VARIATIONS = 5;

const HONORIFIC_REGISTERS = ['honorific', 'standard', 'casual', 'mixed', 'unknown'] as const;

/**
 * A grammar correction keeps the text roughly the same length: it is never empty for non-empty
 * input, never under a third of the input (for inputs of 20+ characters; removing a stutter like
 * "I I I I think so" can legitimately halve a text), never over twice it (+100).
 */
export function grammarOutputSchema(input: string) {
  const inputLength = input.trim().length;
  const minLength = inputLength >= MIN_LENGTH_FOR_RATIO_CHECK ? Math.ceil(inputLength / 3) : 1;
  return z.object({
    fixed_text: z
      .string()
      .refine((s) => s.trim().length >= minLength, 'fixed_text is empty or too short for the input')
      .refine((s) => s.length <= inputLength * 2 + 100, 'fixed_text is too long for the input'),
    // Unknown or missing values are not worth another model call.
    honorific_register: z.enum(HONORIFIC_REGISTERS).catch('unknown'),
  });
}

export type GrammarOutput = z.infer<ReturnType<typeof grammarOutputSchema>>;

/**
 * Tone: 1 to `requested` non-empty versions, each a plausible rewrite of the input. A few extra
 * versions are cut off (models over-deliver now and then; another billed call would be worse),
 * more than twice the request (or than the 5 any request may ask for) is a broken reply.
 */
export function toneOutputSchema(input: string, requested: number) {
  return variationsOutputSchema(maxRewriteLength(input.length), requested);
}

/**
 * Any task that answers `{"variations": [...]}` (tone, reply): 1 to `requested` non-empty strings
 * of at most `maxLength` characters each; extras are cut off, far too many is a broken reply.
 */
export function variationsOutputSchema(maxLength: number, requested: number) {
  return z.object({
    variations: z
      .array(
        z
          .string()
          .refine((s) => s.trim().length > 0, 'empty variation')
          .refine((s) => s.length <= maxLength, 'variation is too long for the input'),
      )
      .min(1, 'no variations')
      .max(Math.max(requested * 2, MAX_TONE_VARIATIONS), 'far more variations than requested')
      .transform((v) => v.slice(0, requested)),
  });
}

/** Upper bound for one reply: a short message may still get a few sentences back. */
export function maxReplyLength(messageLength: number, intentLength = 0): number {
  return Math.max(600, (messageLength + intentLength) * 2 + 300);
}

export type ToneOutput = z.infer<ReturnType<typeof toneOutputSchema>>;

/** Translation: a non-empty translation of plausible length; notes are optional and capped. */
export function translationOutputSchema(input: string) {
  const max = maxTranslationLength(input.length);
  return z.object({
    // Not trimmed: the translation is returned exactly as the model wrote it.
    translated_text: z
      .string()
      .refine((s) => s.trim().length > 0, 'empty translation')
      .refine((s) => s.length <= max, 'translation is too long for the input'),
    // A bad note is dropped rather than costing another model call.
    notes: z.string().max(500).nullish().catch(null).transform((v) => v ?? null),
  });
}

export type TranslationOutput = z.infer<ReturnType<typeof translationOutputSchema>>;
