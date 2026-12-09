import { ChatPromptTemplate } from '@langchain/core/prompts';
import { getAiProviderForTask } from '../../providers/ai/ai.factory';
import { AppError } from '../../middleware/error.middleware';
import { parseAiError } from '../../utils/ai.error';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { detectLanguage } from '../../utils/language.detector';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import logger from '../../utils/logger';
import { CONTENT_SYSTEM_PROMPT, CONTENT_HUMAN_TEMPLATE } from './content.prompt';
import type { ContentGenerateDto } from './content.schema';
import type { BaseMessage } from '@langchain/core/messages';

const SSE_TIMEOUT_MS = 90_000;

const promptTemplate = ChatPromptTemplate.fromMessages([
  ['system', CONTENT_SYSTEM_PROMPT],
  ['human', CONTENT_HUMAN_TEMPLATE],
]);

export const contentService = {
  async buildMessages(dto: ContentGenerateDto): Promise<BaseMessage[]> {
    const sanitizedPrompt = sanitizeForAi(dto.prompt, 2000);
    const language = dto.language === 'auto' ? detectLanguage(sanitizedPrompt) : dto.language;

    return promptTemplate.formatMessages({
      prompt: sanitizedPrompt,
      language,
      style: dto.style,
      maxLength: String(dto.maxLength),
    });
  },

  /**
   * Returns an async generator of text chunks.
   * The controller pipes this into the SSE response stream.
   */
  async *generateStream(
    dto: ContentGenerateDto,
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
  ): AsyncGenerator<string> {
    // Acquire semaphore permit for streaming
    await aiRequestLimiter.acquire();

    try {
      const messages = await contentService.buildMessages(dto);

      // Get provider with token tracking options if provided
      const provider = getAiProviderForTask('content', tokenTracking ? {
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
      } : undefined);

      logger.info('Starting content generation stream', {
        request_id: 'service',
        style: dto.style,
        language: dto.language,
        max_length: dto.maxLength,
        hasTokenTracking: !!tokenTracking,
      });

      // On timeout the provider's stream is aborted too, so it stops generating (and billing) (API-4).
      const abort = new AbortController();
      let timerId: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timerId = setTimeout(() => {
          reject(new Error('timed out'));
          abort.abort();
        }, SSE_TIMEOUT_MS);
      });
      // The race below handles it; this keeps a late rejection from being reported as unhandled.
      timeout.catch(() => undefined);

      async function* streamWithTimeout(): AsyncGenerator<string> {
        const streamGen = provider.stream(messages, { signal: abort.signal });

        while (true) {
          const nextPromise = streamGen[Symbol.asyncIterator]().next();
          const result = await Promise.race([nextPromise, timeout]);

          if (result.done) break;
          if (result.value) yield result.value;
        }
      }

      try {
        yield* streamWithTimeout();
      } catch (err) {
        if (err instanceof AppError) throw err; // e.g. AI_BUDGET_EXCEEDED: keep its code
        const parsed = parseAiError(err as Error);
        logger.error('AI provider error in content generation', {
          request_id: 'service',
          error: (err as Error).message,
          error_code: parsed.code,
        });
        throw new AppError(parsed.code, parsed.message, parsed.statusCode);
      } finally {
        clearTimeout(timerId);
      }
    } finally {
      aiRequestLimiter.release();
    }
  },
};
