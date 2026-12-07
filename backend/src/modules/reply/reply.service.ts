import { ChatPromptTemplate } from '@langchain/core/prompts';
import { JsonOutputParser } from '@langchain/core/output_parsers';
import { executeAiCall, cleanAiJsonResponse, parseAiJson, getAiModelInfo, type AiCallResult } from '../../utils/ai-executor';
import { withCache } from '../../utils/cache';
import { sanitizeForAi } from '../../utils/text-sanitizer';
import { aiRequestLimiter } from '../../utils/concurrency';
import { languageForRouting } from '../../utils/language.detector';
import { detectGibberish } from '../../utils/gibberish-detector';
import { maxReplyLength, variationsOutputSchema } from '../../utils/ai-output';
import { languageName } from '../../utils/language-names';
import { fenceSafe } from '../../utils/prompt-fence';
import { AppError } from '../../middleware/error.middleware';
import { requestLanguage, tibetanActionsEnabled, tibetanNotAvailable } from '../../middleware/action-language.middleware';
import logger from '../../utils/logger';
import { buildIntentBlock, buildReplySystemPrompt, REPLY_HUMAN_TEMPLATE } from './reply.prompt';
import type { ReplyDto, ReplyMood } from './reply.schema';
import type { AiMeta } from '../../types';

export interface ReplyResult {
  mood: ReplyMood;
  language: string;
  /** Up to `variations` replies the user can choose from. */
  replies: string[];
  meta: AiMeta;
}

const parser = new JsonOutputParser();

/** One template per (language, mood), built once: the set is small and fixed. */
const promptTemplates = new Map<string, ChatPromptTemplate>();
function promptTemplateFor(language: string, mood: ReplyMood): ChatPromptTemplate {
  const key = `${language}|${mood}`;
  let template = promptTemplates.get(key);
  if (!template) {
    template = ChatPromptTemplate.fromMessages([
      ['system', buildReplySystemPrompt(language, mood)],
      ['human', REPLY_HUMAN_TEMPLATE],
    ]);
    promptTemplates.set(key, template);
  }
  return template;
}

export const replyService = {
  async reply(dto: ReplyDto, requestId = 'unknown'): Promise<ReplyResult> {
    // The AI time budget counts from here, so waiting for a free AI slot is not added on top (API-4).
    const arrivedAt = Date.now();
    const message = sanitizeForAi(dto.text, 5000);
    const intent = dto.intent ? sanitizeForAi(dto.intent, 1000) : undefined;

    if (detectGibberish(message)) {
      logger.info('Unintelligible input detected for reply', { request_id: requestId, text_length: message.length });
      throw new AppError(
        'UNINTELLIGIBLE_INPUT',
        'Could not understand the message. Please check the text and try again.',
        400,
      );
    }

    // The route refuses Tibetan first (requireActionLanguage); this keeps the service safe on its own.
    const language = requestLanguage(message, dto.language);
    if (language === 'bo' && !tibetanActionsEnabled()) throw tibetanNotAvailable('Reply');

    const cacheParams = {
      text: message,
      mood: dto.mood,
      intent: intent ?? '',
      variations: dto.variations,
      language,
    };
    const outputSchema = variationsOutputSchema(maxReplyLength(message.length, intent?.length ?? 0), dto.variations);

    const result = await withCache('reply', cacheParams, async () => {
      return aiRequestLimiter.execute(async () => {
        const startTime = Date.now();
        const messages = await promptTemplateFor(language, dto.mood).formatMessages({
          language: languageName(language),
          mood: dto.mood,
          variations: String(dto.variations),
          text: fenceSafe(message),
          intent_block: buildIntentBlock(intent ? fenceSafe(intent) : undefined),
        });

        const answered: { value?: AiCallResult } = {};
        const raw = await executeAiCall({
          startedAt: arrivedAt,
          service: 'reply',
          messages,
          textLength: message.length + (intent?.length ?? 0),
          toneVariations: dto.variations,
          // Replies are short rewrites in a register: they share the tone task's models and chains.
          task: 'tone',
          requestId,
          language: languageForRouting(message, language),
          validate: async (r) => {
            await parseAiJson(parser, cleanAiJsonResponse(r), 'reply', requestId, outputSchema);
          },
          onResult: (r) => { answered.value = r; },
        });

        const parsed = await parseAiJson(parser, cleanAiJsonResponse(raw), 'reply', requestId, outputSchema);
        const processingTimeMs = Date.now() - startTime;
        logger.info('Reply completed', {
          request_id: requestId,
          mood: dto.mood,
          language,
          replies_count: parsed.variations.length,
          elapsed_ms: processingTimeMs,
        });
        return { parsed, processingTimeMs, model: answered.value?.model, provider: answered.value?.provider };
      });
    }, { bypass: dto.fresh });

    const routed = getAiModelInfo('tone', language);
    return {
      mood: dto.mood,
      language,
      replies: result.parsed.variations.map((v) => v.trim()),
      meta: {
        model: result.model ?? routed.model,
        provider: result.provider ?? routed.provider,
        processingTimeMs: result.processingTimeMs,
      },
    };
  },
};
