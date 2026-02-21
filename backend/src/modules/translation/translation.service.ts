import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { getAiProvider } from '../../providers/ai/ai.factory';
import { AppError } from '../../middleware/error.middleware';
import { parseAiError, calcAiTimeout, withAiTimeout } from '../../utils/ai.error';
import { detectLanguage } from '../../utils/language.detector';
import { env } from '../../config/env';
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
  async translate(dto: TranslationDto): Promise<TranslationResult> {
    const sourceLang =
      dto.sourceLang === 'auto' ? detectLanguage(dto.text) : dto.sourceLang;

    const startTime = Date.now();
    const provider = getAiProvider();

    const messages = await promptTemplate.formatMessages({
      text: dto.text,
      sourceLang,
      targetLang: dto.targetLang,
    });

    const timeoutMs = calcAiTimeout(dto.text.length);
    logger.info('AI translation request started', {
      provider: env.AI_PROVIDER,
      model: env.GEMINI_MODEL,
      textLength: dto.text.length,
      sourceLang,
      targetLang: dto.targetLang,
      timeoutMs,
    });

    let rawResponse: string;
    try {
      rawResponse = await withAiTimeout(provider.invoke(messages), timeoutMs);
    } catch (err) {
      const parsed = parseAiError(err as Error);
      logger.error('AI provider error in translation', {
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

    let parsed: TranslationAiResponse & { notes?: string | null };
    try {
      parsed = await parser.parse(cleaned);
    } catch (err) {
      logger.error('Translation response JSON parse failed', { error: (err as Error).message });
      throw new AppError('AI_PROVIDER_ERROR', 'AI returned an unparseable response.', 502);
    }

    logger.info('Translation completed', {
      sourceLang,
      targetLang: dto.targetLang,
      processingTimeMs,
    });

    return {
      original: parsed.original_text,
      translated: parsed.translated_text,
      sourceLang: parsed.source_language ?? sourceLang,
      targetLang: parsed.target_language ?? dto.targetLang,
      notes: parsed.notes ?? null,
      meta: {
        model: env.GEMINI_MODEL,
        provider: env.AI_PROVIDER,
        processingTimeMs,
      },
    };
  },
};
