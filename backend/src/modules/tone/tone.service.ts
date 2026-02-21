import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { getAiProvider } from '../../providers/ai/ai.factory';
import { AppError } from '../../middleware/error.middleware';
import { parseAiError, calcAiTimeout, withAiTimeout } from '../../utils/ai.error';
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
    const startTime = Date.now();
    const provider = getAiProvider();

    const messages = await promptTemplate.formatMessages({
      text: dto.text,
      tone: dto.tone,
      variations: String(dto.variations),
    });

    const timeoutMs = calcAiTimeout(dto.text.length, dto.variations);
    logger.info('AI tone adjustment request started', {
      provider: env.AI_PROVIDER,
      model: env.GEMINI_MODEL,
      textLength: dto.text.length,
      tone: dto.tone,
      variations: dto.variations,
      timeoutMs,
    });

    let rawResponse: string;
    try {
      rawResponse = await withAiTimeout(provider.invoke(messages), timeoutMs);
    } catch (err) {
      const parsed = parseAiError(err as Error);
      logger.error('AI provider error in tone adjustment', {
        error: (err as Error).message,
        code: parsed.code,
        provider: env.AI_PROVIDER,
        model: env.GEMINI_MODEL,
        textLength: dto.text.length,
        timeoutMs,
        elapsedMs: Date.now() - startTime,
      });
      throw new AppError(parsed.code, parsed.message, parsed.statusCode);
    }

    const processingTimeMs = Date.now() - startTime;
    const cleaned = rawResponse.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();

    let parsed: ToneAiResponse;
    try {
      parsed = await parser.parse(cleaned);
    } catch (err) {
      logger.error('Tone response JSON parse failed', { error: (err as Error).message });
      throw new AppError('AI_PROVIDER_ERROR', 'AI returned an unparseable response.', 502);
    }

    logger.info('Tone adjustment completed', {
      tone: dto.tone,
      variationsReturned: parsed.variations?.length ?? 0,
      processingTimeMs,
    });

    return {
      original: parsed.original_text,
      tone: parsed.tone,
      language: parsed.language ?? 'unknown',
      variations: parsed.variations ?? [],
      meta: {
        model: env.GEMINI_MODEL,
        provider: env.AI_PROVIDER,
        processingTimeMs,
      },
    };
  },
};
