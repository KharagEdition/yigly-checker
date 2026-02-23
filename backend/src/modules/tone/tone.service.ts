import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { env } from '../../config/env';
import logger from '../../utils/logger';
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
  async adjust(dto: ToneAdjustDto): Promise<ToneAdjustResult> {
    // Sanitize input
    const sanitizedText = sanitizeForAi(dto.text, 5000);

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

        // Execute AI call
        const rawResponse = await executeAiCall({
          service: 'tone',
          messages,
          textLength: sanitizedText.length,
          toneVariations: dto.variations,
        });

        const processingTimeMs = Date.now() - startTime;

        // Clean and parse response
        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'tone');

        logger.info('Tone adjustment completed', {
          request_id: 'service',
          tone: dto.tone,
          variations_count: parsed.variations?.length ?? 0,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs };
      });
    });

    // Get model info
    const model = env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
                  env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
                  env.ANTHROPIC_MODEL;

    return {
      original: result.parsed.original_text,
      tone: result.parsed.tone,
      language: result.parsed.language ?? 'unknown',
      variations: result.parsed.variations ?? [],
      meta: {
        model,
        provider: env.AI_PROVIDER,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
