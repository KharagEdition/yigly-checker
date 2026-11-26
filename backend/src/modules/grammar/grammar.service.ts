import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache, cacheVersion } from '../../utils/cache';
import { cleanSentText, type SentText } from '../../utils/sent-text';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage, languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { computeCorrections } from '../../utils/grammar-diff';
import { grammarOutputSchema } from '../../utils/ai-output';
import { canonicalLanguage } from '../../utils/language-names';
import { env } from '../../config/env';
import { runTibetanRules, flagsForOriginal } from '../../utils/tibetan/engine';
import { vetoModelEdits } from '../../utils/tibetan/model-veto';
import { TIBETAN_RULES_VERSION } from '../../utils/tibetan/rule-fixes';
import { isLanguageToolEnabled, tryLanguageTool } from '../../providers/languagetool/languagetool.provider';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { buildGrammarPrompt, type GrammarMode } from './grammar.prompt';
import { labelClarityEdits } from './grammar.clarity';
import { DICTIONARY_HINT_TEMPLATE, dictionaryCacheParam, dictionaryPromptValue, dictionaryWords } from './grammar.dictionary';
import type { GrammarCheckDto } from './grammar.schema';
import type { AiMeta, GrammarCorrection, CorrectionGroup, PossibleIssue } from '../../types';

export interface GrammarCheckResult {
  original: string;
  corrected: string;
  isCorrect: boolean;
  language: string;
  honorificRegister: string;
  /** The mode the check really did: `clarity` only for English text; any other language gets `grammar`. */
  mode: GrammarMode;
  corrections: GrammarCorrection[];
  correctionGroups?: CorrectionGroup[];
  /** Tibetan only: places a rule is unsure about (nothing was changed there). */
  possibleIssues?: PossibleIssue[];
  suggestions: string[];
  meta: AiMeta;
}

const parser = new JsonOutputParser();

/** One template per prompt (a handful: English grammar, English clarity, the shared prompt, Tibetan). */
const templates = new Map<string, ChatPromptTemplate>();
function templateFor(system: string, human: string): ChatPromptTemplate {
  const key = `${system}\u0000${human}`;
  let t = templates.get(key);
  if (!t) {
    t = ChatPromptTemplate.fromMessages([['system', system], ['human', human]]);
    templates.set(key, t);
  }
  return t;
}

export function createCorrectionGroups(corrections: GrammarCorrection[]): CorrectionGroup[] {
  const groupsMap = new Map<string, {
    pattern: string;
    confidenceSum: number;
    correctionIds: string[];
  }>();

  corrections.forEach((correction, index) => {
    const groupId = correction.group_id || `manual_${index}`;

    if (!groupsMap.has(groupId)) {
      groupsMap.set(groupId, {
        pattern: correction.original,
        confidenceSum: 0,
        correctionIds: [],
      });
    }

    const group = groupsMap.get(groupId)!;
    group.confidenceSum += correction.confidence;
    group.correctionIds.push(`correction_${index}`);
  });

  return Array.from(groupsMap.entries()).map(([groupId, group]) => ({
    group_id: groupId,
    pattern: group.pattern,
    instance_count: group.correctionIds.length,
    avg_confidence: group.confidenceSum / group.correctionIds.length,
    correction_ids: group.correctionIds,
  }));
}

/**
 * Give a result computed on the cleaned text in the text the client sent (audit API-1): `original`
 * is the sent text, `corrected` keeps its leading and trailing whitespace, and every span is a
 * UTF-16 offset into the sent text, with `original` = sent.slice(start, end). A span that started
 * or ended inside a character NFC changed widens to the whole character; its replacement (and each
 * option) widens with the same cleaned characters, so applying it gives the same text.
 */
function toSentText(
  sent: SentText,
  r: Omit<GrammarCheckResult, 'original' | 'correctionGroups'> & { possibleIssues: PossibleIssue[] },
): GrammarCheckResult {
  const corrections = r.corrections.map((c) => {
    const span = sent.toRaw(c.start_index, c.end_index);
    return {
      ...c,
      original: sent.raw.slice(span.start, span.end),
      replacement: span.prefix + c.replacement + span.suffix,
      start_index: span.start,
      end_index: span.end,
    };
  });
  const possibleIssues = r.possibleIssues.map((p) => {
    const span = sent.toRaw(p.start_index, p.end_index);
    return {
      ...p,
      original: sent.raw.slice(span.start, span.end),
      options: p.options.map((o) => span.prefix + o + span.suffix),
      start_index: span.start,
      end_index: span.end,
    };
  });
  return {
    ...r,
    original: sent.raw,
    corrected: sent.withEdges(r.corrected),
    corrections,
    correctionGroups: createCorrectionGroups(corrections),
    possibleIssues,
  };
}

export const grammarService = {
  async check(
    /** `mode` may be left out by internal callers (the public try endpoint): it means the grammar check. */
    dto: Omit<GrammarCheckDto, 'mode'> & {
      mode?: GrammarMode;
      /**
       * The user's dictionary words in this text (check-v2). Only the prompt hint and the cache key use
       * them here; the caller filters the answer (grammar-v2.service.ts keepDictionaryWords).
       */
      dictionary?: readonly string[];
    },
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
    /** The signed-in user's uid: counts once towards confirming a cached answer (API-7). */
    voter?: string,
  ): Promise<GrammarCheckResult> {
    // The AI time budget counts from here, so waiting for a free AI slot is not added on top (API-4).
    const arrivedAt = Date.now();
    // The model gets a cleaned copy (trimmed, control characters removed, NFC). The response is given
    // back in the text the client sent: see toSentText above (audit API-1).
    const sent = cleanSentText(dto.text, 5000);
    const sanitizedText = sent.cleaned;

    // Reject gibberish / unintelligible input up-front — saves the AI call.
    // (Previously this relied on per-correction confidence from the model;
    //  detection is now local and consistent with tone/translation.)
    if (detectGibberish(sanitizedText)) {
      logger.info('Rejected unintelligible grammar input', { request_id: requestId });
      throw new AppError(
        'UNINTELLIGIBLE_INPUT',
        'Could not understand the input. Please check your text and try again with clearer language.',
        400,
      );
    }

    // The reply must be a plausible correction of this text (audit BE-11); see utils/ai-output.ts.
    const outputSchema = grammarOutputSchema(sanitizedText);

    // Detect language if auto. A given language is reduced to one code ("English", "EN" -> "en"),
    // so aliases neither miss the English model chain nor split the cache (audit LLM-8).
    const detectedLang = dto.language === 'auto' ? detectLanguage(sanitizedText) : canonicalLanguage(dto.language);
    // The routing language picks the prompt too: Tibetan script labelled "en" gets the Tibetan prompt.
    const routingLang = languageForRouting(sanitizedText, detectedLang);
    const tibetanPrompt = detectedLang === 'bo' && env.TIBETAN_PROMPT_HINTS_ENABLED;
    const prompt = buildGrammarPrompt(routingLang === 'bo' ? 'bo' : detectedLang, dto.mode ?? 'grammar', tibetanPrompt);
    const mode = prompt.mode;
    // Valid entries that occur in the text, sorted: the same set in any order gives the same prompt and key.
    const dictionary = dictionaryWords(dto.text, dto.dictionary);

    // ── Hybrid (PROTOTYPE, English-only, opt-in) ──
    // Try the deterministic LanguageTool engine first. If it resolves the text
    // we return WITHOUT an LLM call. Tibetan has no rule engine, so it always
    // uses the LLM path below.
    // Clarity needs the model: LanguageTool only fixes errors.
    if (isLanguageToolEnabled() && detectedLang === 'en' && mode === 'grammar') {
      const ltStart = Date.now();
      const lt = await tryLanguageTool(sanitizedText, 'en-US');
      // LanguageTool is a third party too: its corrected text gets the same plausibility check, and
      // the LLM answers when it fails.
      if (lt && lt.corrections.length > 0 && outputSchema.safeParse({ fixed_text: lt.fixedText }).success) {
        logger.info('Grammar resolved via LanguageTool (no LLM call)', {
          request_id: requestId,
          correction_count: lt.corrections.length,
        });
        return toSentText(sent, {
          corrected: lt.fixedText,
          isCorrect: false,
          language: detectedLang,
          honorificRegister: 'unknown',
          mode,
          corrections: lt.corrections,
          possibleIssues: [],
          suggestions: [],
          meta: { model: 'languagetool', provider: 'languagetool', processingTimeMs: Date.now() - ltStart },
        });
      }
    }

    // Build cache key params. The prompt and the model are part of the key, so a changed prompt or a new
    // model never reuses an answer given under the old one.
    // The key holds the language the model is CHOSEN by (Tibetan script labelled "en" goes to the
    // Tibetan models), so answers from different models never share an entry (audit API-7).
    const routedModel = getAiModelInfo('grammar', routingLang).model;
    const promptVersion = cacheVersion(...prompt.cacheParts, routedModel);
    const cacheParams = {
      text: sanitizedText,
      language: routingLang,
      mode,
      prompt: promptVersion,
      // Only with words, so a request without words keeps its key. A hash of the sorted words, never the
      // words: an answer given before a word was added is never reused for a text with that word, and
      // users with the same words in this text still share answers.
      ...(dictionary.length ? { dictionary: dictionaryCacheParam(dictionary) } : {}),
    };
    // What the client may key its own copy by: the prompt, the model and (Tibetan) the rules applied after it.
    const resultVersion = cacheVersion(promptVersion, detectedLang === 'bo' && env.TIBETAN_RULES_ENABLED ? TIBETAN_RULES_VERSION : '');
    let fromCache = false;

    // Execute with caching and concurrency control
    const result = await withCache('grammar', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        // Build messages
        // With dictionary words, one line before the text asks the model to keep them; the words are a
        // template value. Without words, the messages are exactly what they were.
        const messages = dictionary.length
          ? await templateFor(prompt.system, DICTIONARY_HINT_TEMPLATE + prompt.human).formatMessages({
              text: sanitizedText,
              dictionary: dictionaryPromptValue(dictionary),
            })
          : await templateFor(prompt.system, prompt.human).formatMessages({ text: sanitizedText });

        // Which model answered (the English chain may fall back to a later model).
        const answered: { value?: AiCallResult } = {};

        // Execute AI call with token tracking if provided
        const rawResponse = await executeAiCall({
          startedAt: arrivedAt,
          service: 'grammar',
          messages,
          textLength: sanitizedText.length,
          task: 'grammar',
          requestId,
          language: routingLang,
          // A reply that is not valid grammar JSON counts as a failed attempt, so the next model gets a turn.
          validate: async (raw) => {
            await parseAiJson(parser, cleanAiJsonResponse(raw), 'grammar', requestId, outputSchema);
          },
          onResult: (r) => { answered.value = r; },
          usageOptions: tokenTracking ? {
            uid: tokenTracking.uid,
            reservationId: tokenTracking.reservationId,
            dateKey: tokenTracking.dateKey,
            estimatedTokens: tokenTracking.estimatedTokens,
            onTokenUsage: async (usage) => {
              await tokenQuotaRepository.recordUsage(
                tokenTracking.uid,
                tokenTracking.dateKey,
                usage.inputTokens,
                usage.outputTokens,
                tokenTracking.estimatedTokens,
                usage.systemTokens,
              );
            },
          } : undefined,
        });

        const processingTimeMs = Date.now() - startTime;

        // Clean and parse response
        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'grammar', requestId, outputSchema);

        logger.info('Grammar AI call completed', {
          request_id: requestId,
          language: detectedLang,
          fixed_text_length: parsed.fixed_text.length,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    }, {
      // Two answers are the same when the model's text and register are; timings and model are not compared.
      answerOf: (r) => r.parsed,
      onHit: () => { fromCache = true; },
      voter,
    });

    const modelText = result.parsed.fixed_text;
    // Tibetan: the model misses particle and shad / tsheg mistakes a rule can catch for free, so those
    // repairs are applied to its answer (see utils/tibetan/rule-fixes.ts). English is never touched.
    // First undo the model's known bad habits (pronoun upgrades, གྲྭ་པ → གྲྭ་བ, an ergative on a present-tense
    // subject), then run the rules on what is left.
    const ruled = detectedLang === 'bo' && env.TIBETAN_RULES_ENABLED ? runTibetanRules(vetoModelEdits(sanitizedText, modelText).text) : null;
    const fixedText = ruled ? ruled.text : modelText;

    // Reconstruct corrections by diffing original against the model's output.
    // This replaces the verbose per-error array the model used to emit, which
    // was the dominant output-token cost. Offsets index into sanitizedText here; toSentText maps
    // them to the sent text.
    const diffed = computeCorrections(sanitizedText, fixedText, detectedLang);
    const corrections = mode === 'clarity' ? labelClarityEdits(diffed) : diffed;

    // isCorrect is derived: no diff means the text was already correct.
    const isCorrect = corrections.length === 0;

    // Possible issues: found by rules in the corrected text, reported on the original text. Only where the
    // text is the same in both (a flag that touches a correction waits for the next check).
    const possibleIssues: PossibleIssue[] = ruled
      ? flagsForOriginal(ruled.flags, corrections, sanitizedText, fixedText).map((f) => ({
          rule_id: f.ruleId,
          error_type: f.type,
          original: sanitizedText.slice(f.start, f.end),
          options: f.options?.length ? f.options : f.replacement ? [f.replacement] : [],
          start_index: f.start,
          end_index: f.end,
          explanation: f.explanation,
        }))
      : [];

    logger.info('Grammar corrections computed', {
      request_id: requestId,
      language: detectedLang,
      correction_count: corrections.length,
    });

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('grammar', routingLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    return toSentText(sent, {
      corrected: fixedText,
      isCorrect,
      language: detectedLang,
      honorificRegister: result.parsed.honorific_register,
      mode,
      corrections,
      possibleIssues,
      suggestions: [],
      meta: {
        model,
        provider,
        processingTimeMs: fromCache ? 0 : result.processingTimeMs,
        cached: fromCache,
        cacheVersion: resultVersion,
      },
    });
  },
};
