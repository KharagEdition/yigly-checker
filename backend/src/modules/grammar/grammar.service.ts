import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache, cacheVersion } from '../../utils/cache';
import { calcAiTimeout } from '../../utils/ai.error';
import { askInPieces, chunkSizeFor, mergeRegisters } from '../../utils/long-text';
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
import { enableDictionaryPairs, enableWordCheck } from '../../utils/tibetan/server-lexicon';
import { choiceSpots, choiceUserMessage, parseChoices, applyChoices, CHOICE_SYSTEM_PROMPT } from '../../utils/tibetan/ai-choice';
import type { RuleFinding } from '../../utils/tibetan/rules/types';
import { isLanguageToolEnabled, tryLanguageTool } from '../../providers/languagetool/languagetool.provider';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { buildGrammarPrompt, type GrammarMode } from './grammar.prompt';
import { labelClarityEdits } from './grammar.clarity';
import type { GrammarCheckDto } from './grammar.schema';
import type { AiMeta, GrammarCorrection, CorrectionGroup, PossibleIssue } from '../../types';

/** Names the choice prompt in the cache keys: a changed prompt never reuses an old choice. */
// the full check ranks spelling suggestions with the segmenter's dictionary (server only; the apps' bundle does not)
enableDictionaryPairs();
enableWordCheck();

const choicePromptVersion = (): string => cacheVersion('tibetan-choice-v1', CHOICE_SYSTEM_PROMPT);

interface ChoiceContext {
  routingLang: string;
  requestId?: string;
  voter?: string;
  tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number };
}

/**
 * Tibetan: ask the model which of the rules' options fits each possible issue (or keep the words), apply its
 * picks and run the rules once more (a changed verb can need a new particle). It can only put forms the rules
 * offered into the text. Any failure (no answer, an unreadable one, the model chain down) keeps the result
 * as it was: the possible issues stay cards.
 */
async function pickTibetanOptions(ruled: { text: string; flags: RuleFinding[] }, ctx: ChoiceContext): Promise<{ text: string; flags: RuleFinding[] }> {
  const spots = choiceSpots(ruled.text, ruled.flags);
  if (!spots.length) return ruled;
  try {
    const routedModel = getAiModelInfo('grammar', ctx.routingLang).model;
    const user = choiceUserMessage(ruled.text, spots);
    const choices = await withCache('grammar', {
      text: user,
      language: ctx.routingLang,
      mode: 'tibetan-choice',
      prompt: cacheVersion(choicePromptVersion(), routedModel),
    }, () => aiRequestLimiter.execute(async () => {
      const raw = await executeAiCall({
        service: 'grammar',
        messages: [new SystemMessage(CHOICE_SYSTEM_PROMPT), new HumanMessage(user)],
        textLength: user.length,
        task: 'grammar',
        requestId: ctx.requestId,
        language: ctx.routingLang,
        validate: (r) => {
          if (!parseChoices(r, spots.length)) throw new Error('unreadable choices');
        },
        // Not reserved up front: the whole cost is counted against the user's quota afterwards.
        usageOptions: ctx.tokenTracking ? {
          uid: ctx.tokenTracking.uid,
          reservationId: ctx.tokenTracking.reservationId,
          dateKey: ctx.tokenTracking.dateKey,
          estimatedTokens: 0,
          onTokenUsage: async (usage) => {
            await tokenQuotaRepository.recordUsage(ctx.tokenTracking!.uid, ctx.tokenTracking!.dateKey, usage.inputTokens, usage.outputTokens, 0, usage.systemTokens);
          },
        } : undefined,
      });
      return parseChoices(raw, spots.length) ?? [];
    }), { voter: ctx.voter });
    const picked = applyChoices(ruled.text, spots, choices);
    if (!picked.applied.length) return ruled;
    const again = runTibetanRules(picked.text);
    logger.info('Tibetan options chosen by the model', { request_id: ctx.requestId, spots: spots.length, applied: picked.applied.length });
    return { text: again.text, flags: again.flags };
  } catch (err) {
    logger.warn('Tibetan option choice skipped', { request_id: ctx.requestId, err: (err as Error).message });
    return ruled;
  }
}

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
function correctionsToSent(sent: SentText, list: GrammarCorrection[]): GrammarCorrection[] {
  return list.map((c) => {
    const span = sent.toRaw(c.start_index, c.end_index);
    return {
      ...c,
      original: sent.raw.slice(span.start, span.end),
      replacement: span.prefix + c.replacement + span.suffix,
      start_index: span.start,
      end_index: span.end,
    };
  });
}

function toSentText(
  sent: SentText,
  r: Omit<GrammarCheckResult, 'original' | 'correctionGroups'> & { possibleIssues: PossibleIssue[] },
): GrammarCheckResult {
  const corrections = correctionsToSent(sent, r.corrections);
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

/**
 * What the AI model itself changed in a grammar check, before the Tibetan rule repairs are applied to
 * its answer: the AI side of the rules-vs-AI comparison (modules/grammar/rules-vs-ai.capture.ts). Spans
 * index the text the client sent, like the answer's.
 */
export interface ModelAnswer {
  corrections: GrammarCorrection[];
  /** Fixes in the answer the user got (the model's plus the rules' repairs). */
  finalCount: number;
  language: string;
  model: string;
  provider: string;
  /** Time of the model call; 0 when the cache answered. */
  latencyMs: number;
  cached: boolean;
}

export const grammarService = {
  async check(
    /** `mode` may be left out by internal callers (the public try endpoint): it means the grammar check. */
    dto: Omit<GrammarCheckDto, 'mode'> & { mode?: GrammarMode },
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
    /** The signed-in user's uid: counts once towards confirming a cached answer (API-7). */
    voter?: string,
    /** Told what the model changed, when a model answered a grammar-mode check. Never fails the check. */
    onModelAnswer?: (answer: ModelAnswer) => void,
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
    };
    // What the client may key its own copy by: the prompt, the model and (Tibetan) the rules applied after it.
    const tibetanRules = detectedLang === 'bo' && env.TIBETAN_RULES_ENABLED;
    const aiChoice = tibetanRules && mode === 'grammar' && env.TIBETAN_AI_CHOICE_ENABLED;
    const resultVersion = cacheVersion(promptVersion, tibetanRules ? TIBETAN_RULES_VERSION : '', aiChoice ? choicePromptVersion() : '');
    let fromCache = false;

    /**
     * One model answer for `text` (the whole text, or one piece of a long one): the response cache, the global
     * AI queue, the model chain. A piece is keyed in the cache exactly as a check of that text alone would be.
     */
    const askModel = (text: string, piece?: { index: number; timeoutMs: number }) => {
      let cached = false;
      const promise = withCache('grammar', { ...cacheParams, text }, async () => {
        return aiRequestLimiter.execute(async () => {
          const startTime = Date.now();

          // Build messages
          const messages = await templateFor(prompt.system, prompt.human).formatMessages({ text });
          const schema = text === sanitizedText ? outputSchema : grammarOutputSchema(text);

          // Which model answered (the English chain may fall back to a later model).
          const answered: { value?: AiCallResult } = {};

          // Execute AI call with token tracking if provided
          const rawResponse = await executeAiCall({
            startedAt: arrivedAt,
            // Pieces share the whole request's time budget, counted from its arrival.
            ...(piece ? { timeoutMs: piece.timeoutMs } : {}),
            service: 'grammar',
            messages,
            textLength: text.length,
            task: 'grammar',
            requestId,
            language: routingLang,
            // A reply that is not valid grammar JSON counts as a failed attempt, so the next model gets a turn.
            validate: async (raw) => {
              await parseAiJson(parser, cleanAiJsonResponse(raw), 'grammar', requestId, schema);
            },
            onResult: (r) => { answered.value = r; },
            usageOptions: tokenTracking ? {
              uid: tokenTracking.uid,
              reservationId: tokenTracking.reservationId,
              dateKey: tokenTracking.dateKey,
              // The reservation is corrected once: by the whole text's call, or by the first piece's.
              estimatedTokens: piece && piece.index > 0 ? 0 : tokenTracking.estimatedTokens,
              onTokenUsage: async (usage) => {
                await tokenQuotaRepository.recordUsage(
                  tokenTracking.uid,
                  tokenTracking.dateKey,
                  usage.inputTokens,
                  usage.outputTokens,
                  piece && piece.index > 0 ? 0 : tokenTracking.estimatedTokens,
                  usage.systemTokens,
                );
              },
            } : undefined,
          });

          const processingTimeMs = Date.now() - startTime;

          // Clean and parse response
          const cleaned = cleanAiJsonResponse(rawResponse);
          const parsed = await parseAiJson(parser, cleaned, 'grammar', requestId, schema);

          logger.info('Grammar AI call completed', {
            request_id: requestId,
            language: detectedLang,
            fixed_text_length: parsed.fixed_text.length,
            elapsed_ms: processingTimeMs,
            ...(piece ? { piece: piece.index } : {}),
          });

          return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
        });
      }, {
        // Two answers are the same when the model's text and register are; timings and model are not compared.
        answerOf: (r) => r.parsed,
        onHit: () => { cached = true; },
        voter,
      });
      return promise.then((value) => ({ value, cached }));
    };

    // A long text goes to the model in pieces, side by side (utils/long-text.ts, off by default). The pieces'
    // fixed texts are joined into one fixed text for the whole text, and everything after this point (rules,
    // diff, offsets) runs on the whole text as before, so every offset is in the whole text.
    const size = chunkSizeFor('grammar', sanitizedText, routingLang);
    let result: { parsed: { fixed_text: string; honorific_register: string }; processingTimeMs: number; model?: string; provider?: string };
    if (size) {
      const piecesStart = Date.now();
      const timeoutMs = calcAiTimeout(sanitizedText.length);
      const answer = await askInPieces(sanitizedText, size, requestId, (piece, index) =>
        piece ? askModel(piece, { index, timeoutMs }) : Promise.resolve({ value: { parsed: { fixed_text: '', honorific_register: 'unknown' }, processingTimeMs: 0, model: undefined as string | undefined, provider: undefined as string | undefined }, cached: true }),
      );
      const first = answer.pieces.find((p) => p.value.model)?.value;
      fromCache = answer.cacheHits === answer.pieces.length;
      result = {
        parsed: {
          fixed_text: answer.pieces.map((p) => p.lead + p.value.parsed.fixed_text + p.trail).join(''),
          honorific_register: mergeRegisters(answer.pieces.map((p) => p.value.parsed.honorific_register)),
        },
        processingTimeMs: Date.now() - piecesStart,
        model: first?.model,
        provider: first?.provider,
      };
      logger.info('Grammar check sent in pieces', { request_id: requestId, pieces: answer.pieces.length, cache_hits: answer.cacheHits });
    } else {
      const answer = await askModel(sanitizedText);
      fromCache = answer.cached;
      result = answer.value;
    }

    const modelText = result.parsed.fixed_text;
    // Tibetan: the model misses particle and shad / tsheg mistakes a rule can catch for free, so those
    // repairs are applied to its answer (see utils/tibetan/rule-fixes.ts). English is never touched.
    // First undo the model's known bad habits (pronoun upgrades, གྲྭ་པ → གྲྭ་བ, an ergative on a present-tense
    // subject), then run the rules on what is left.
    const vetoed = tibetanRules ? vetoModelEdits(sanitizedText, modelText) : null;
    const afterRules = vetoed ? runTibetanRules(vetoed.text) : null;
    // Then the model chooses among the options of the rules' possible issues (a second, small call, only when
    // there are any): measured on 1,305 benchmark cases, 86.4% → 90.6% of errors fixed, no more harm.
    const ruled = afterRules && aiChoice ? await pickTibetanOptions(afterRules, { routingLang, requestId, voter, tokenTracking }) : afterRules;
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
    // Edits of the model that were undone but are still a fair choice (an ergative in a present-tense clause):
    // offered as a card on the original words, when no correction touches them.
    for (const s of vetoed?.suggestions ?? []) {
      if (sanitizedText.slice(s.start, s.end) !== s.original) continue;
      if (corrections.some((c) => c.start_index < s.end && s.start < c.end_index)) continue;
      if (possibleIssues.some((p) => p.start_index < s.end && s.start < p.end_index)) continue;
      possibleIssues.push({ rule_id: s.ruleId, error_type: 'grammar', original: s.original, options: [s.replacement], start_index: s.start, end_index: s.end, explanation: s.explanation });
    }

    logger.info('Grammar corrections computed', {
      request_id: requestId,
      language: detectedLang,
      correction_count: corrections.length,
    });

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('grammar', routingLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    if (onModelAnswer && mode === 'grammar') {
      try {
        // The model's own edits: with the rules' repairs in, rule fixes would always count as found by the AI.
        const own = ruled ? computeCorrections(sanitizedText, modelText, detectedLang) : diffed;
        onModelAnswer({
          corrections: correctionsToSent(sent, own),
          finalCount: corrections.length,
          language: detectedLang,
          model,
          provider,
          latencyMs: fromCache ? 0 : result.processingTimeMs,
          cached: fromCache,
        });
      } catch (err) {
        logger.warn('Rules-vs-AI capture skipped', { request_id: requestId, err: (err as Error).message });
      }
    }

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
