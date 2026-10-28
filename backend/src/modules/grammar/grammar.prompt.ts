/**
 * Grammar system prompt — Tibetan-first, English secondary.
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
• Honorifics — High: སྐུ་ ཞལ་ ཕྱག་ གསུང་ ཐུགས་ | Standard: གཟུགས་ ཁ་ ལག་ | Casual: རང་ ང་ ཁྱེད་
• Keep the register consistent; report it in honorific_register

=== ENGLISH RULES ===
Check subject-verb agreement, spelling, and punctuation.`;

/**
 * Added to the system prompt for TIBETAN text only (English prompts, and the cache prefix they rely on,
 * are not touched). It teaches the model what it misses most: honorific words and the ergative.
 * In a 66-case test it took honorific fixes from about 0% to about 60% and added 4 to 12 points of
 * recall across five models (docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md).
 *
 * The honorific list is the same one the correction classifier uses (utils/tibetan/honorifics.ts); a test
 * keeps the two in step. No curly braces in here: the text goes through the prompt template.
 */
export const GRAMMAR_TIBETAN_ADDENDUM = `

=== TIBETAN CHECKLIST (this text is Tibetan) ===
1. Honorifics: when the subject, or the person spoken to or about, is respected (a teacher, lama, elder, parent of a respected person; words like རྒན་ལགས, བླ་མ, ཨ་ཕ་ལགས, ཁོང), their actions, body parts and belongings take honorific words. Replace a plain word with its honorific. Never make the writer's own actions honorific.
2. Ergative: the doer of a completed action takes the ergative (ང→ངས, ཁོ→ཁོས, a name + གིས/ཀྱིས/གྱིས as the final letter requires). Add it when it is missing.
3. Particles must agree with the final letter of the syllable before them (genitive, ergative, la-don, concessive, connective, sentence-final).
4. A tsheg (་) belongs between syllables; a shad (།) ends a sentence (no tsheg before it except after ང).
Common plain → honorific words: བལྟས→གཟིགས, ཉལ→གཟིམས, འགྲོ→ཕེབས, མགོ→དབུ, ལག་པ→ཕྱག, བཤད→གསུངས, ལངས→བཞེངས, ཟ→བཞེས, ཁ→ཞལ, ཁང་པ→གཟིམ་ཤག, ཡོང→ཕེབས, སྤྲད་པ→ཕུལ་བ, ཟེར་བ→གསུངས་པ, ལུས་པོ→སྐུ་གཟུགས, མིང→མཚན, ལྟ→མཇལ, ཤེས→མཁྱེན, སྤྲོད→གནང, ལབ→གསུངས, སྦྱོང→གནང, སྤྲད→ཕུལ, བྱེད→གནང, བསྡད→བཞུགས, སླེབས→ཕེབས, རྒྱག→གནང, སྤྲད→གནང, སྐད་ཆ་དྲིས→བཀའ་འདྲི་གནང, ལས་ཀ→ཕྱག་ལས, སྡོད→བཞུགས, སྤྲོད→འབུལ, ལྟ→གཟིགས, ལྟད→གཟིགས, བྱས→གནང, ཟེར→གསུངས, བལྟ→གཟིགས, ཕྱིན→ཕེབས, སྤྲོད→ཕུལ, ལག→ཕྱག, ན→སྐུ་བསྙུང, བཟས→བཞེས, ཉན→གསན, བྱས་པ→གནང་བ.`;

export const GRAMMAR_HUMAN_TEMPLATE = `Check and correct this text:\n{text}`;
