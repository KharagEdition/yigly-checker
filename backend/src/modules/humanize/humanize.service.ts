import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import {
  HUMANIZE_SYSTEM_PROMPT,
  HUMANIZE_HUMAN_TEMPLATE,
  VOICE_INSTRUCTIONS,
  buildVoiceBlock,
} from './humanize.prompt';
import type { HumanizeDto } from './humanize.schema';
import type { HumanizeAiResponse, AiMeta } from '../../types';

export interface HumanizeResult {
  original: string;
  humanized: string;
  voice: string;
  language: string;
  meta: AiMeta;
}

const parser = new JsonOutputParser<HumanizeAiResponse>();

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', HUMANIZE_SYSTEM_PROMPT],
  ['human', HUMANIZE_HUMAN_TEMPLATE],
]);

export const humanizeService = {
  async humanize(
    dto: HumanizeDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): Promise<HumanizeResult> {
    const sanitizedText = sanitizeForAi(dto.text, 5000);

    if (detectGibberish(sanitizedText)) {
      logger.info('Unintelligible input detected for humanize', {
        request_id: requestId,
        text_length: sanitizedText.length,
      });
      throw new AppError(
        'UNINTELLIGIBLE_INPUT',
        'Could not understand the input. Please check your text and try again with clearer language.',
        400,
      );
    }

    const detectedLang = dto.language === 'auto' ? detectLanguage(sanitizedText) : dto.language;

    // The sample only matters for the custom voice; presets ignore it.
    const voiceSample =
      dto.voice === 'custom' && dto.voiceSample ? sanitizeForAi(dto.voiceSample, 1500) : undefined;

    const cacheParams = {
      text: sanitizedText,
      voice: dto.voice,
      voiceSample: voiceSample ?? '',
      language: detectedLang,
    };

    const result = await withCache('humanize', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();

        const messages = await promptTemplate.formatMessages({
          language: detectedLang,
          voice: dto.voice,
          voice_instructions: VOICE_INSTRUCTIONS[dto.voice],
          voice_block: buildVoiceBlock(voiceSample),
          text: sanitizedText,
        });

        const rawResponse = await executeAiCall({
          service: 'humanize',
          messages,
          textLength: sanitizedText.length + (voiceSample?.length ?? 0),
          task: 'humanize',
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

        const cleaned = cleanAiJsonResponse(rawResponse);
        const parsed = await parseAiJson(parser, cleaned, 'humanize', requestId);

        // An empty rewrite is a model failure; don't cache it as a result.
        if (!parsed.text || !parsed.text.trim()) {
          throw new AppError('AI_INVALID_RESPONSE', 'The AI returned an empty rewrite. Please try again.', 502);
        }

        logger.info('Humanize completed', {
          request_id: requestId,
          voice: dto.voice,
          language: detectedLang,
          input_length: sanitizedText.length,
          output_length: parsed.text.length,
          elapsed_ms: processingTimeMs,
        });

        return { parsed, processingTimeMs };
      });
    });

    const { model, provider } = getAiModelInfo('humanize');

    return {
      original: sanitizedText,
      humanized: (result.parsed.text ?? '').trim(),
      voice: dto.voice,
      language: detectedLang,
      meta: {
        model,
        provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
