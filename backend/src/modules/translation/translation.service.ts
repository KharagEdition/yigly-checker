import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage } from '../../utils/language.detector';
import logger from '../../utils/logger';
import { TRANSLATION_SYSTEM_PROMPT, TRANSLATION_HUMAN_TEMPLATE } from './translation.prompt';
import type { TranslationDto } from './translation.schema';
import type { TranslationAiResponse, AiMeta } from '../../types';

export interface TranslationResult {
  original: string;
  translated: string;
  sourceLang: string;
  targetLang: string;
  notes: string | null;
  meta: AiMeta;
}

const parser = new JsonOutputParser<TranslationAiResponse & { notes?: string | null }>();

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', TRANSLATION_SYSTEM_PROMPT],
  ['human', TRANSLATION_HUMAN_TEMPLATE],
]);

export const translationService = {
  async translate(dto: TranslationDto, requestId = 'unknown'): Promise<TranslationResult> {
    // Sanitize input
    const sanitizedText = sanitizeForAi(dto.text, 5000);

    // Detect source language
    const sourceLang = dto.sourceLang === 'auto' ? detectLanguage(sanitizedText) : dto.sourceLang;

    // Build cache key params
    const cacheParams = {
      text: sanitizedText,
      sourceLang,
      targetLang: dto.targetLang,
    };

    // Execute with caching and concurrency control
    const result = await withCache('translation', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        // Build messages
        const messages = await promptTemplate.formatMessages({
          text: sanitizedText,
          sourceLang,
          targetLang: dto.targetLang,
        });

        // Execute AI call
        const rawResponse = await executeAiCall({
          service: 'translation',
          messages,
          textLength: sanitizedText.length,
          task: 'translation',
          requestId,
        });

        const processingTimeMs = Date.now() - startTime;

        // Clean and parse response
        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'translation', requestId);

        logger.info('Translation completed', {
          request_id: requestId,
          source_lang: sourceLang,
          target_lang: dto.targetLang,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs };
      });
    });

    // Get model info from task-based routing
    const { model, provider } = getAiModelInfo('translation');

    return {
      original: result.parsed.original_text,
      translated: result.parsed.translated_text,
      sourceLang: result.parsed.source_language ?? sourceLang,
      targetLang: result.parsed.target_language ?? dto.targetLang,
      notes: result.parsed.notes ?? null,
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
