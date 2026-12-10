import { ChatPromptTemplate } from '@langchain/core/prompts';
import { HumanMessage } from '@langchain/core/messages';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache, cacheVersion } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage, languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { languageName, canonicalLanguage } from '../../utils/language-names';
import { translationOutputSchema } from '../../utils/ai-output';
import { tibetanTranslationModel } from '../../config/model-routing';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { TRANSLATION_SYSTEM_PROMPT, TRANSLATION_HUMAN_TEMPLATE } from './translation.prompt';
import type { TranslationDto } from './translation.schema';
import type { AiMeta } from '../../types';

export interface TranslationResult {
  original: string;
  translated: string;
  sourceLang: string;
  targetLang: string;
  notes: string | null;
  meta: AiMeta;
}

const parser = new JsonOutputParser();

const TIBETAN_SCRIPT = /[\u0F00-\u0FFF]/;

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', TRANSLATION_SYSTEM_PROMPT],
  ['human', TRANSLATION_HUMAN_TEMPLATE],
]);

export const translationService = {
  async translate(
    dto: TranslationDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
    /** The signed-in user's uid: counts once towards confirming a cached answer (API-7). */
    voter?: string,
  ): Promise<TranslationResult> {
    // Sanitize input
    // The AI time budget counts from here, so waiting for a free AI slot is not added on top (API-4).
    const arrivedAt = Date.now();
    const sanitizedText = sanitizeForAi(dto.text, 5000);

    // Check for gibberish/unintelligible input before processing
    if (detectGibberish(sanitizedText)) {
      logger.info('Unintelligible input detected for translation', {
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

    // Detect source language
    const sourceLang = dto.sourceLang === 'auto' ? detectLanguage(sanitizedText) : dto.sourceLang;

    // Clear names for the prompt ("bo", "tibetan" -> "Tibetan")
    const sourceName = languageName(sourceLang);
    const targetName = languageName(dto.targetLang);

    // Same language: nothing to translate, and no AI call to pay for.
    if (sourceName === targetName) {
      const { model, provider } = getAiModelInfo('translation');
      return {
        original: sanitizedText,
        translated: sanitizedText,
        sourceLang,
        targetLang: dto.targetLang,
        notes: null,
        meta: { model, provider, processingTimeMs: 0 },
      };
    }

    // Tibetan source text runs through the Tibetan model chain; other text uses the default model. With
    // AI_TIBETAN_TRANSLATION_MODEL set, a Tibetan target is routed as Tibetan too, so both directions start
    // with that model (off by default: English-to-Tibetan stays on the default model).
    const tibetanTarget = canonicalLanguage(dto.targetLang) === 'bo' && tibetanTranslationModel() !== null;
    const routingLang = tibetanTarget ? 'bo' : languageForRouting(sanitizedText, canonicalLanguage(sourceLang));

    // Build cache key params. One code per language, so "bo" and "Tibetan" share an entry (LLM-8).
    // The prompt and the model are part of the key, so a changed prompt or model never reuses old answers.
    const promptVersion = cacheVersion(TRANSLATION_SYSTEM_PROMPT, TRANSLATION_HUMAN_TEMPLATE, getAiModelInfo('translation', routingLang).model);
    const cacheParams = {
      text: sanitizedText,
      sourceLang: canonicalLanguage(sourceLang),
      targetLang: canonicalLanguage(dto.targetLang),
      prompt: promptVersion,
    };
    let fromCache = false;

    // The reply must be a non-empty translation of plausible length (audit BE-11).
    const outputSchema = translationOutputSchema(sanitizedText);

    // Execute with caching and concurrency control
    const result = await withCache('translation', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();
        // Which model answered (the Tibetan chain may fall back to a later model).
        const answered: { value?: AiCallResult } = {};

        // One model call. `extra` is appended as a follow-up instruction for the retry below.
        const callModel = async (extra?: string) => {
          const messages = await promptTemplate.formatMessages({
            text: sanitizedText,
            sourceLang: sourceName,
            targetLang: targetName,
          });
          if (extra) messages.push(new HumanMessage(extra));

          const rawResponse = await executeAiCall({
            startedAt: arrivedAt,
            service: 'translation',
            messages,
            textLength: sanitizedText.length,
            task: 'translation',
            requestId,
            language: routingLang,
            // A reply that is not valid translation JSON counts as a failed attempt, so the next model gets a turn.
            validate: async (raw) => {
              await parseAiJson(parser, cleanAiJsonResponse(raw), 'translation', requestId, outputSchema);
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

          const cleaned = cleanAiJsonResponse(rawResponse);
          return parseAiJson(parser, cleaned, 'translation', requestId, outputSchema);
        };

        let parsed = await callModel();

        // The model sometimes answers Tibetan requests in Wylie romanization.
        // Retry once with an explicit instruction rather than return unusable text.
        if (targetName === 'Tibetan' && !TIBETAN_SCRIPT.test(parsed.translated_text)) {
          logger.warn('Tibetan translation came back without Tibetan script; retrying once', {
            request_id: requestId,
          });
          parsed = await callModel(
            'Your answer was not written in Tibetan script. Write the translation in Tibetan script ' +
              '(Unicode, like བོད་ཡིག) — not Wylie or any other romanization. Use the same JSON format.',
          );
        }

        const processingTimeMs = Date.now() - startTime;

        logger.info('Translation completed', {
          request_id: requestId,
          source_lang: sourceLang,
          target_lang: dto.targetLang,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    }, {
      answerOf: (r) => ({ translated: r.parsed.translated_text, notes: r.parsed.notes ?? null }),
      voter,
      onHit: () => { fromCache = true; },
    });

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('translation', routingLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    return {
      original: sanitizedText,
      translated: result.parsed.translated_text,
      sourceLang,
      targetLang: dto.targetLang,
      notes: result.parsed.notes,
      meta: {
        model,
        provider,
        processingTimeMs: fromCache ? 0 : result.processingTimeMs,
        cached: fromCache,
        cacheVersion: promptVersion,
      },
    };
  },
};
