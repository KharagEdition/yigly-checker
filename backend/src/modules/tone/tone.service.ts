import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage, languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { TONE_SYSTEM_PROMPT, TONE_HUMAN_TEMPLATE } from './tone.prompt';
import type { ToneAdjustDto } from './tone.schema';
import type { ToneAiResponse, AiMeta } from '../../types';

export interface ToneAdjustResult {
  original: string;
  tone: string;
  language: string;
  variations: string[];
  meta: AiMeta;
}

const parser = new JsonOutputParser<ToneAiResponse>();

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', TONE_SYSTEM_PROMPT],
  ['human', TONE_HUMAN_TEMPLATE],
]);

export const toneService = {
  async adjust(
    dto: ToneAdjustDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): Promise<ToneAdjustResult> {
    // Sanitize input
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

    // Detect language server-side (no longer relying on AI echo)
    const detectedLang = dto.language === 'auto' ? detectLanguage(sanitizedText) : dto.language;

    // Build cache key params — include language so same text in different langs never collides
    const cacheParams = {
      text: sanitizedText,
      tone: dto.tone,
      variations: dto.variations,
      language: detectedLang,
      // "3 more": a one-off key, so the cache is missed and new versions are written.
      ...(dto.fresh ? { fresh: `${Date.now()}-${Math.random()}` } : {}),
    };

    // Execute with caching and concurrency control
    const result = await withCache('tone', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        // Build messages — pass detected language explicitly so the model cannot guess wrong
        const messages = await promptTemplate.formatMessages({
          text: sanitizedText,
          tone: dto.tone,
          variations: String(dto.variations),
          language: detectedLang,
        });

        // Which model answered (the English chain may fall back to a later model).
        const answered: { value?: AiCallResult } = {};

        // Execute AI call with token tracking if provided
        const rawResponse = await executeAiCall({
          service: 'tone',
          messages,
          textLength: sanitizedText.length,
          toneVariations: dto.variations,
          task: 'tone',
          requestId,
          language: languageForRouting(sanitizedText, detectedLang),
          // A reply that is not valid tone JSON counts as a failed attempt, so the next model gets a turn.
          validate: async (raw) => {
            await parseAiJson(parser, cleanAiJsonResponse(raw), 'tone', requestId);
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
        const parsed = await parseAiJson(parser, cleaned, 'tone', requestId);

        logger.info('Tone adjustment completed', {
          request_id: requestId,
          tone: dto.tone,
          variations_count: parsed.variations?.length ?? 0,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    });

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('tone', detectedLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    return {
      original: sanitizedText,
      tone: dto.tone,
      language: detectedLang,
      variations: result.parsed.variations ?? [],
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
