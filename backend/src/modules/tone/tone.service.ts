import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import { TONE_SYSTEM_PROMPT, TONE_HUMAN_TEMPLATE } from './tone.prompt';
import type { ToneAdjustDto } from './tone.schema';
import type { ToneAiResponse, AiMeta } from '../../types';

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

    // Build cache key params
    const cacheParams = {
      text: sanitizedText,
      tone: dto.tone,
      variations: dto.variations,
    };

    // Execute with caching and concurrency control
    const result = await withCache('tone', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        // Build messages
        const messages = await promptTemplate.formatMessages({
          text: sanitizedText,
          tone: dto.tone,
          variations: String(dto.variations),
        });

        // Execute AI call with token tracking if provided
        const rawResponse = await executeAiCall({
          service: 'tone',
          messages,
          textLength: sanitizedText.length,
          toneVariations: dto.variations,
          task: 'tone',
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
        const parsed = await parseAiJson(parser, cleaned, 'tone', requestId);

        logger.info('Tone adjustment completed', {
          request_id: requestId,
          tone: dto.tone,
          variations_count: parsed.variations?.length ?? 0,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs };
      });
    });

    // Get model info from task-based routing
    const { model, provider } = getAiModelInfo('tone');

    return {
      original: result.parsed.original_text,
      tone: result.parsed.tone,
      language: result.parsed.language ?? 'unknown',
      variations: result.parsed.variations ?? [],
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
