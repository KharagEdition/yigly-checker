import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { getAiProvider } from '../../providers/ai/ai.factory';
import { AppError } from '../../middleware/error.middleware';
import { parseAiError, calcAiTimeout, withAiTimeout } from '../../utils/ai.error';
import { detectLanguage } from '../../utils/language.detector';
import { env } from '../../config/env';
import logger from '../../utils/logger';
import { GRAMMAR_SYSTEM_PROMPT, GRAMMAR_HUMAN_TEMPLATE } from './grammar.prompt';
import type { GrammarCheckDto } from './grammar.schema';
import type { GrammarAiResponse, AiMeta } from '../../types';

export interface GrammarCheckResult {
  original: string;
  corrected: string;
  isCorrect: boolean;
  language: string;
  honorificRegister: string;
  corrections: GrammarAiResponse['corrections'];
  suggestions: string[];
  meta: AiMeta;
}

const parser = new JsonOutputParser<GrammarAiResponse>();

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', GRAMMAR_SYSTEM_PROMPT],
  ['human', GRAMMAR_HUMAN_TEMPLATE],
]);

export const grammarService = {
  async check(dto: GrammarCheckDto): Promise<GrammarCheckResult> {
    const detectedLang =
      dto.language === 'auto' ? detectLanguage(dto.text) : dto.language;

    const startTime = Date.now();

    const provider = getAiProvider();

    // Build the prompt messages
    const messages = await promptTemplate.formatMessages({ text: dto.text });

    const timeoutMs = calcAiTimeout(dto.text.length);
    logger.info('AI grammar check request started', {
      provider: env.AI_PROVIDER,
      model: env.GEMINI_MODEL,
      textLength: dto.text.length,
      timeoutMs,
    });

    let rawResponse: string;
    try {
      rawResponse = await withAiTimeout(provider.invoke(messages), timeoutMs);
    } catch (err) {
      const parsed = parseAiError(err as Error);
      logger.error('AI provider error in grammar check', {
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

    // Strip potential markdown code fences before parsing
    const cleaned = rawResponse.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();

    let parsed: GrammarAiResponse;
    try {
      parsed = await parser.parse(cleaned);
    } catch (err) {
      logger.error('Grammar response JSON parse failed', { rawResponse, error: (err as Error).message });
      throw new AppError('AI_PROVIDER_ERROR', 'AI returned an unparseable response.', 502);
    }

    logger.info('Grammar check completed', {
      uid: 'service',
      language: detectedLang,
      issueCount: parsed.corrections?.length ?? 0,
      processingTimeMs,
    });

    return {
      original: parsed.original_text,
      corrected: parsed.fixed_text,
      isCorrect: parsed.is_correct,
      language: parsed.language ?? detectedLang,
      honorificRegister: (parsed as GrammarAiResponse & { honorific_register?: string }).honorific_register ?? 'unknown',
      corrections: parsed.corrections ?? [],
      suggestions: parsed.suggestions ?? [],
      meta: {
        model: env.GEMINI_MODEL,
        provider: env.AI_PROVIDER,
        processingTimeMs,
      },
    };
  },
};
