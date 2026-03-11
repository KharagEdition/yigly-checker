import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage } from '../../utils/language.detector';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { TRANSLATION_SYSTEM_PROMPT, TRANSLATION_HUMAN_TEMPLATE } from './translation.prompt';
import type { TranslationDto } from './translation.schema';
import type { TranslationAiResponse, AiMeta } from '../../types';

/** Minimum ratio of alphabetic characters to detect meaningful text */
const MIN_ALPHA_RATIO = 0.3;

/** Common keyboard patterns that suggest gibberish */
const KEYBOARD_PATTERNS = [
  'qwerty', 'asdfgh', 'zxcvbn', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm',
  '12345', 'abcd', 'xyz',
];

/** Check if text appears to be gibberish or too short to process meaningfully */
function detectGibberish(text: string): boolean {
  const normalized = text.toLowerCase().trim();

  // Too short to be meaningful
  if (normalized.length < 3) return true;

  // Check for common keyboard patterns
  for (const pattern of KEYBOARD_PATTERNS) {
    if (normalized.includes(pattern)) return true;
  }

  // Check if it's all the same character repeated (e.g., "aaaa", "11111")
  if (/^(.)\1{3,}$/.test(normalized)) return true;

  // Count alphabetic characters (including Tibetan range)
  const alphaChars = normalized.replace(/[^a-zA-Z\u0F00-\u0FFF]/g, '').length;
  const alphaRatio = alphaChars / normalized.length;

  // If less than 30% alphabetic, likely gibberish or random characters
  return alphaRatio < MIN_ALPHA_RATIO;
}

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
  async translate(
    dto: TranslationDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): Promise<TranslationResult> {
    // Sanitize input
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

        // Execute AI call with token tracking if provided
        const rawResponse = await executeAiCall({
          service: 'translation',
          messages,
          textLength: sanitizedText.length,
          task: 'translation',
          requestId,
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
