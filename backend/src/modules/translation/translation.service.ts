import { ChatPromptTemplate } from '@langchain/core/prompts';
import { HumanMessage } from '@langchain/core/messages';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache, cacheVersion } from '../../utils/cache';
import { calcAiTimeout } from '../../utils/ai.error';
import { askInPieces, chunkSizeFor } from '../../utils/long-text';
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

    /**
     * One translation of `text` (the whole text, or one piece of a long one): the response cache, the global AI
     * queue, the model chain. A piece is keyed in the cache exactly as a translation of that text alone would be.
     */
    const askModel = (text: string, piece?: { index: number; timeoutMs: number }) => {
      let cached = false;
      // The reply must be a non-empty translation of plausible length (audit BE-11).
      const outputSchema = translationOutputSchema(text);
      const promise = withCache('translation', { ...cacheParams, text }, async () => {
        return aiRequestLimiter.execute(async () => {
          const startTime = Date.now();
          // Which model answered (the Tibetan chain may fall back to a later model).
          const answered: { value?: AiCallResult } = {};
          const estimatedTokens = piece && piece.index > 0 ? 0 : tokenTracking?.estimatedTokens ?? 0;

          // One model call. `extra` is appended as a follow-up instruction for the retry below.
          const callModel = async (extra?: string) => {
            const messages = await promptTemplate.formatMessages({
              text,
              sourceLang: sourceName,
              targetLang: targetName,
            });
            if (extra) messages.push(new HumanMessage(extra));

            const rawResponse = await executeAiCall({
              startedAt: arrivedAt,
              // Pieces share the whole request's time budget, counted from its arrival.
              ...(piece ? { timeoutMs: piece.timeoutMs } : {}),
              service: 'translation',
              messages,
              textLength: text.length,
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
                // The reservation is corrected once: by the whole text's call, or by the first piece's.
                estimatedTokens,
                onTokenUsage: async (usage) => {
                  await tokenQuotaRepository.recordUsage(
                    tokenTracking.uid,
                    tokenTracking.dateKey,
                    usage.inputTokens,
                    usage.outputTokens,
                    estimatedTokens,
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
            ...(piece ? { piece: piece.index } : {}),
          });

          return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
        });
      }, {
        answerOf: (r) => ({ translated: r.parsed.translated_text, notes: r.parsed.notes ?? null }),
        voter,
        onHit: () => { cached = true; },
      });
      return promise.then((value) => ({ value, cached }));
    };

    // A long text is translated in pieces, side by side (utils/long-text.ts, off by default), and the pieces are
    // joined with the original paragraph and sentence breaks between them.
    const size = chunkSizeFor('translation', sanitizedText, canonicalLanguage(sourceLang), canonicalLanguage(dto.targetLang));
    let result: { parsed: { translated_text: string; notes?: string | null }; processingTimeMs: number; model?: string; provider?: string };
    if (size) {
      const piecesStart = Date.now();
      const timeoutMs = calcAiTimeout(sanitizedText.length);
      const answer = await askInPieces(sanitizedText, size, requestId, (piece, index) => askModel(piece, { index, timeoutMs }));
      const first = answer.pieces.find((p) => p.value.model)?.value;
      fromCache = answer.cacheHits === answer.pieces.length;
      const notes = [...new Set(answer.pieces.map((p) => p.value.parsed.notes).filter((n): n is string => !!n && !!n.trim()))];
      result = {
        parsed: {
          translated_text: answer.pieces.map((p) => p.lead + p.value.parsed.translated_text.trim() + p.trail).join(''),
          notes: notes.length ? notes.join('\n') : null,
        },
        processingTimeMs: Date.now() - piecesStart,
        model: first?.model,
        provider: first?.provider,
      };
      logger.info('Translation sent in pieces', { request_id: requestId, pieces: answer.pieces.length, cache_hits: answer.cacheHits });
    } else {
      const answer = await askModel(sanitizedText);
      fromCache = answer.cached;
      result = answer.value;
    }

    // The model that actually answered; the routed model when a cached result has none.
    const routed = getAiModelInfo('translation', routingLang);
    const model = result.model ?? routed.model;
    const provider = result.provider ?? routed.provider;

    return {
      original: sanitizedText,
      translated: result.parsed.translated_text,
      sourceLang,
      targetLang: dto.targetLang,
      notes: result.parsed.notes ?? null,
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
