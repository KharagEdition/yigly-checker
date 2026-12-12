import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage, languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { toneOutputSchema } from '../../utils/ai-output';
import { canonicalLanguage, languageName } from '../../utils/language-names';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { buildToneSystemPrompt, TONE_HUMAN_TEMPLATE } from './tone.prompt';
import type { ToneAdjustDto } from './tone.schema';
import type { AiMeta } from '../../types';
import { streamAiCall } from '../../utils/ai-stream';
import { VariationDeltas, type AnswerStream } from '../../utils/sse-answer';

export interface ToneAdjustResult {
  original: string;
  tone: string;
  language: string;
  variations: string[];
  meta: AiMeta;
}

const parser = new JsonOutputParser();

/**
 * One template per (language, tone): only the requested tone's instructions are sent. The set is
 * small and fixed (known language codes x 7 tones), so templates are built once and kept.
 */
const promptTemplates = new Map<string, ChatPromptTemplate>();
function promptTemplateFor(language: string, tone: ToneAdjustDto['tone']): ChatPromptTemplate {
  const key = `${language}|${tone}`;
  let template = promptTemplates.get(key);
  if (!template) {
    template = ChatPromptTemplate.fromMessages([
      ['system', buildToneSystemPrompt(language, tone)],
      ['human', TONE_HUMAN_TEMPLATE],
    ]);
    promptTemplates.set(key, template);
  }
  return template;
}

/** Everything both answer paths (JSON and streamed) need: the checked text, its language, the prompt, the reply check. */
async function prepare(dto: ToneAdjustDto, requestId: string) {
  const sanitizedText = sanitizeForAi(dto.text, 5000);

  // Check for gibberish/unintelligible input before processing
  if (detectGibberish(sanitizedText)) {
    logger.info('Unintelligible input detected for tone adjustment', {
      request_id: requestId,
      text_length: sanitizedText.length,
      text_preview: sanitizedText.slice(0, 50),
    });

    throw new AppError(
      'UNINTELLIGIBLE_INPUT',
      'Could not understand the input. Please check your text and try again with clearer language.',
      400
    );
  }

  // Detect language server-side (no longer relying on AI echo); a given one is reduced to one
  // code, so aliases neither miss the English model chain nor split the cache (audit LLM-8).
  const detectedLang = dto.language === 'auto' ? detectLanguage(sanitizedText) : canonicalLanguage(dto.language);

  // The reply must be 1 to `variations` plausible rewrites (audit BE-11); see utils/ai-output.ts.
  const outputSchema = toneOutputSchema(sanitizedText, dto.variations);

  // Build messages — pass detected language explicitly so the model cannot guess wrong
  // The model gets the language by name ("English", "Tibetan"), not as a code.
  const messages = () => promptTemplateFor(detectedLang, dto.tone).formatMessages({
    text: sanitizedText,
    tone: dto.tone,
    variations: String(dto.variations),
    language: languageName(detectedLang),
  });

  return { sanitizedText, detectedLang, outputSchema, messages, routing: languageForRouting(sanitizedText, detectedLang) };
}

function usageFor(tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number }) {
  return tokenTracking ? {
    uid: tokenTracking.uid,
    reservationId: tokenTracking.reservationId,
    dateKey: tokenTracking.dateKey,
    estimatedTokens: tokenTracking.estimatedTokens,
    onTokenUsage: async (usage: { inputTokens: number; outputTokens: number; systemTokens: number }) => {
      await tokenQuotaRepository.recordUsage(
        tokenTracking.uid,
        tokenTracking.dateKey,
        usage.inputTokens,
        usage.outputTokens,
        tokenTracking.estimatedTokens,
        usage.systemTokens,
      );
    },
  } : undefined;
}

export const toneService = {
  async adjust(
    dto: ToneAdjustDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): Promise<ToneAdjustResult> {
    // The AI time budget counts from here, so waiting for a free AI slot is not added on top (API-4).
    const arrivedAt = Date.now();
    const { sanitizedText, detectedLang, outputSchema, messages: buildMessages, routing } = await prepare(dto, requestId);

    // Build cache key params — include language so same text in different langs never collides
    const cacheParams = {
      text: sanitizedText,
      tone: dto.tone,
      variations: dto.variations,
      language: detectedLang,
    };

    // Execute with caching and concurrency control. "3 more" (fresh) skips the cache both ways:
    // its versions must be new, and nobody would ever read them back (audit LLM-9).
    const result = await withCache('tone', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        const messages = await buildMessages();

        // Which model answered (the English chain may fall back to a later model).
        const answered: { value?: AiCallResult } = {};

        // Execute AI call with token tracking if provided
        const rawResponse = await executeAiCall({
          startedAt: arrivedAt,
          service: 'tone',
          messages,
          textLength: sanitizedText.length,
          toneVariations: dto.variations,
          task: 'tone',
          requestId,
          language: routing,
          // A reply that is not valid tone JSON counts as a failed attempt, so the next model gets a turn.
          validate: async (raw) => {
            await parseAiJson(parser, cleanAiJsonResponse(raw), 'tone', requestId, outputSchema);
          },
          onResult: (r) => { answered.value = r; },
          usageOptions: usageFor(tokenTracking),
        });

        const processingTimeMs = Date.now() - startTime;

        // Clean and parse response
        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'tone', requestId, outputSchema);

        logger.info('Tone adjustment completed', {
          request_id: requestId,
          tone: dto.tone,
          variations_count: parsed.variations.length,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    }, { bypass: dto.fresh });

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('tone', detectedLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    return {
      original: sanitizedText,
      tone: dto.tone,
      language: detectedLang,
      variations: result.parsed.variations,
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },

  /**
   * The same rewrite, streamed (utils/sse-answer.ts): each version's text goes to `out` as it is written, and the
   * result is the same object `adjust` returns. Not cached and not de-duplicated: a stream is always new.
   */
  async adjustStream(
    dto: ToneAdjustDto,
    requestId: string,
    tokenTracking: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number } | undefined,
    out: AnswerStream,
  ): Promise<ToneAdjustResult> {
    const arrivedAt = Date.now();
    const { sanitizedText, detectedLang, outputSchema, messages, routing } = await prepare(dto, requestId);
    return aiRequestLimiter.execute(async () => {
      const startTime = Date.now();
      const deltas = new VariationDeltas(out.delta);
      const { raw, result } = await streamAiCall({
        startedAt: arrivedAt,
        service: 'tone',
        messages: await messages(),
        textLength: sanitizedText.length,
        toneVariations: dto.variations,
        task: 'tone',
        requestId,
        language: routing,
        validate: async (r) => {
          await parseAiJson(parser, cleanAiJsonResponse(r), 'tone', requestId, outputSchema);
        },
        usageOptions: usageFor(tokenTracking),
        onText: (t) => deltas.push(t),
        onReset: () => { deltas.reset(); out.reset(); },
        onComplete: () => out.complete(),
        signal: out.signal,
      });
      const parsed = await parseAiJson(parser, cleanAiJsonResponse(raw), 'tone', requestId, outputSchema);
      return {
        original: sanitizedText,
        tone: dto.tone,
        language: detectedLang,
        variations: parsed.variations,
        meta: { model: result.model, provider: result.provider, processingTimeMs: Date.now() - startTime },
      };
    });
  },
};
