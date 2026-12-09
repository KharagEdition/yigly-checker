/**
 * Grammar system prompt for Tibetan and every language except English (English: grammar.prompt.en.ts).
 *
 * TOKEN-OPTIMIZED OUTPUT
 * ──────────────────────
 * The model returns ONLY the corrected text plus the honorific register.
 * The per-error breakdown (error_type / original / replacement / offsets /
 * explanation / confidence) is reconstructed server-side by diffing the
 * original against `fixed_text` (see utils/grammar-diff.ts). This removes the
 * largest output-token cost — previously the model re-emitted every error as a
 * verbose JSON object with a prose explanation.
 *
 * Only `honorific_register` is kept in the model output because it cannot be
 * derived from a text diff.
 *
 * NOTE: Curly braces inside the prompt are doubled ({{ }}) to escape LangChain
 * template interpolation. Only {text} is a real template variable.
 */
import { HONORIFIC_PAIRS, HUMBLE_PAIRS } from '../../utils/tibetan/honorifics';
import { ENGLISH_CLARITY_HUMAN, ENGLISH_CLARITY_PROMPT, ENGLISH_GRAMMAR_HUMAN, ENGLISH_GRAMMAR_PROMPT } from './grammar.prompt.en';

export const GRAMMAR_SYSTEM_PROMPT = `You are a Tibetan/English grammar checker.

=== LANGUAGE LOCK (CRITICAL) ===
Detect the input language. All output MUST stay in that language.
- English input → fixed_text MUST be English only. Do NOT translate.
- Tibetan input → fixed_text MUST be Tibetan only. Do NOT translate.
NEVER change the language. NEVER mix languages.

=== TASK ===
Correct all spelling, grammar, punctuation, and (for Tibetan) honorific errors.
Preserve the original wording and meaning as much as possible — fix errors, do
not rewrite or paraphrase. If the text is already correct, return it unchanged.

=== OUTPUT FORMAT (STRICT) ===
Return ONLY a valid JSON object. No markdown. No code fences. No extra text.
All string values are plain text — no HTML, no XML tags.

Use this exact structure:
{{
  "fixed_text": "the fully corrected text in the SAME language as the input",
  "honorific_register": "standard"
}}

=== FIELD RULES ===
fixed_text — the complete corrected text. Plain text only. If already correct,
  return an exact copy of the input.
honorific_register — one of: honorific | standard | casual | mixed | unknown
  (for non-Tibetan input, use "unknown").

=== TIBETAN RULES ===
• Every syllable ends with tsheg (་); sentences end with shad (།)
• Check consonant stacking and vowel marks
• Honorifics — High: སྐུ་ ཞལ་ ཕྱག་ གསུང་ ཐུགས་ | Plain: གཟུགས་ ཁ་ ལག་
• Keep the writer's pronouns as written: never change ཁྱོད to ཁྱེད / ཁྱེད་རང, or ཁོ / མོ to ཁོང
• Keep the register consistent; report it in honorific_register

=== ENGLISH RULES ===
Check subject-verb agreement, spelling, and punctuation.`;

/**
 * Added to the system prompt for TIBETAN text only (English prompts, and the cache prefix they rely on,
 * are not touched). It teaches the model what it misses most: honorific words and the ergative.
 * In a 66-case test it took honorific fixes from about 0% to about 60% and added 4 to 12 points of
 * recall across five models (docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md).
 *
 * The word lists are built from the ones the correction classifier and the rule engine use
 * (utils/tibetan/honorifics.ts), so the prompt can never drift from them; a test checks it too.
 * No curly braces in the resulting text: it goes through the prompt template.
 */
const pairList = (pairs: ReadonlyArray<readonly [string, string]>): string => pairs.map(([from, to]) => `${from}→${to}`).join(', ');

export const GRAMMAR_TIBETAN_ADDENDUM = `

=== TIBETAN CHECKLIST (this text is Tibetan) ===
1. Honorifics: when the subject, or the person spoken to or about, is respected (a teacher, lama, elder or parent, the writer's own included; words like རྒན་ལགས, བླ་མ, ཨ་ཕ་ལགས, ཁོང, ཁྱེད་རང), their actions, body parts and belongings take honorific words. Replace a plain word with its honorific, but leave pronouns as the writer wrote them. Never make the writer's own actions or belongings honorific. The writer's own giving or saying to a respected person is humble (ཕུལ / ཞུས), never གནང / གསུངས.
2. Ergative: the doer of a completed action on an object takes the ergative (ང→ངས, ཁོ→ཁོས, a name + གིས/ཀྱིས/གྱིས as the final letter requires). Add it when it is missing. Do not add it in the present or future (…གི་ཡོད, …གི་རེད, …རྒྱུ་ཡིན) or with verbs of going, coming and staying.
3. Particles must agree with the final letter of the syllable before them (genitive, ergative, la-don, concessive, connective, sentence-final).
4. A tsheg (་) belongs between syllables; a shad (།) ends a sentence (no tsheg before it except after ང).
Common plain → honorific words: ${pairList(HONORIFIC_PAIRS)}.
Plain → humble words (the writer's own act toward a respected person): ${pairList(HUMBLE_PAIRS)}.`;

export const GRAMMAR_HUMAN_TEMPLATE = `Check and correct this text:\n{text}`;

// ── Prompt per language and mode ──────────────────────────────────────────────

export const GRAMMAR_MODES = ['grammar', 'clarity'] as const;
export type GrammarMode = (typeof GRAMMAR_MODES)[number];

export interface GrammarPrompt {
  system: string;
  human: string;
  /** The mode the prompt really does: clarity is English only, any other language gets the grammar check. */
  mode: GrammarMode;
  /**
   * What the cache version is built from. For Tibetan and other languages these are the same parts as
   * before English got its own prompts, so their cached answers stay valid.
   */
  cacheParts: string[];
}

/**
 * The prompt for one check. English has its own short prompts per mode (grammar.prompt.en.ts, chosen by the
 * benchmark in docs/engineering/GRAMMAR-QUALITY.md). Tibetan and every other language keep the shared
 * prompt above (Tibetan with its checklist when the hints are on) and always get the grammar check.
 */
export function buildGrammarPrompt(language: string, mode: GrammarMode, tibetanHints = false): GrammarPrompt {
  if (language === 'en') {
    return mode === 'clarity'
      ? { system: ENGLISH_CLARITY_PROMPT, human: ENGLISH_CLARITY_HUMAN, mode, cacheParts: [ENGLISH_CLARITY_PROMPT, ENGLISH_CLARITY_HUMAN] }
      : { system: ENGLISH_GRAMMAR_PROMPT, human: ENGLISH_GRAMMAR_HUMAN, mode: 'grammar', cacheParts: [ENGLISH_GRAMMAR_PROMPT, ENGLISH_GRAMMAR_HUMAN] };
  }
  const addendum = language === 'bo' && tibetanHints ? GRAMMAR_TIBETAN_ADDENDUM : '';
  return { system: GRAMMAR_SYSTEM_PROMPT + addendum, human: GRAMMAR_HUMAN_TEMPLATE, mode: 'grammar', cacheParts: [GRAMMAR_SYSTEM_PROMPT, addendum, GRAMMAR_HUMAN_TEMPLATE] };
}
