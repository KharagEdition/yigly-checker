import type { SUPPORTED_TONES } from './tone.schema';

export type Tone = (typeof SUPPORTED_TONES)[number];

/**
 * What one language adds to the tone prompt. One file per language (tone.prompt.en.ts,
 * tone.prompt.bo.ts, ...); a language without its own file uses tone.prompt.generic.ts.
 *
 * Only the requested tone's entry is sent, never the whole table. Plain text: no curly braces
 * (the prompt is a LangChain template, and a stray brace would be read as a variable).
 */
export interface ToneLanguagePack {
  /** Writing rules for this language (vocabulary to avoid, script and punctuation). */
  rules: string;
  /** What each tone means in this language, with do / don't and, where useful, one example. */
  tones: Record<Tone, string>;
}
