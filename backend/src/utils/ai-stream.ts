/**
 * Streamed model answers for Rewrite (tone), Humanize and Reply (timeout plan Step 3,
 * backend/docs/LONG-TEXT-CHUNKING.md §6). The client sees the answer as it is written instead of waiting for all
 * of it: the first words after about a second instead of the whole answer after 2–15 s.
 *
 * The same models, in the same order and within the same limits as a non-streamed call (utils/ai-executor.ts):
 * the task's model chain (getModelChain), at most MAX_CALLS_PER_REQUEST calls, at most MAX_REJECTED_REPLIES
 * replies refused by `validate`, the usage-tracking provider (budget check, token counts). When a model fails or
 * its finished answer is refused, the next model starts over and the client is told to clear what it showed
 * (`onReset`). The hedged second attempt of the non-streamed path is not used here (utils/ai-hedge.ts has a
 * hedgedStream for /v1/content): a streamed answer shows its progress, so a slow first model is visible, not
 * silent. The request's analytics get the same chain note as a non-streamed call (hedge fields false).
 *
 * Time: the first text must arrive within the attempt's share of the request's time budget (as a non-streamed
 * attempt must finish within it); once text flows, the answer may run up to STREAM_MAX_MS.
 */

import type { BaseMessage } from '@langchain/core/messages';
import { getAiProviderForModel } from '../providers/ai/ai.factory';
import type { UsageTrackingOptions } from '../providers/ai/usage-tracking.provider';
import { getModelChain } from '../config/model-routing';
import { getModelForTask, getProviderForModel, type AiTask, type ChainStep } from '../config/models';
import { AppError } from '../middleware/error.middleware';
import { calcAiTimeout, customerMessage, parseAiError } from './ai.error';
import { planChainCalls, MAX_REJECTED_REPLIES, type AiCallResult } from './ai-executor';
import { recordAiAnswer, recordAiFailure } from './ai-monitor';
import { aiFailureMeta } from '../analytics/ai-failure-meta';
import { requestTimings } from '../analytics/request-timings';
import logger from './logger';

/** Longest a streamed answer may run once text flows (as /v1/content/generate). */
export const STREAM_MAX_MS = 90_000;
/** Same share of the time budget a non-streamed attempt gets (ai-executor CHAIN_ATTEMPT_SHARE / minimum). */
const ATTEMPT_SHARE = 0.4;
const MIN_ATTEMPT_MS = 4_000;
const MIN_START_MS = 1_500;

export interface StreamCallOptions {
  service: string;
  messages: BaseMessage[];
  task: AiTask;
  language?: string;
  textLength?: number;
  toneVariations?: number;
  /** When the request arrived; the time budget counts from here. */
  startedAt?: number;
  requestId?: string;
  usageOptions?: UsageTrackingOptions;
  /** Checks the finished answer; throw to refuse it (the next model then gets a turn). */
  validate?: (raw: string) => void | Promise<void>;
  /** Each piece of text as it arrives. */
  onText: (text: string) => void;
  /** The text sent so far is void: a later model starts the answer again. */
  onReset: () => void;
  /** A model's whole answer has been shown (before the final check): from here the client has read an answer. */
  onComplete?: () => void;
  /** Aborted when the client goes away: the model call stops too (and stops being billed). */
  signal?: AbortSignal;
}

class RefusedAnswer extends Error {
  constructor(readonly reason: unknown) {
    super((reason as Error)?.message ?? 'answer refused');
  }
}

/** The models a streamed request may call, in order (the non-chain tasks: their default model). */
function streamChain(task: AiTask, language?: string): ChainStep[] {
  return getModelChain(task, language) ?? [{ model: getModelForTask(task), attempts: 1 }];
}

/** Stream one model's answer; resolves with the whole text. Rejects on a provider error or a timeout. */
async function streamOnce(
  model: string,
  options: StreamCallOptions,
  firstTextMs: number,
  onText: (text: string) => void,
): Promise<string> {
  const provider = getAiProviderForModel(
    model,
    options.usageOptions ? { ...options.usageOptions, task: options.usageOptions.task ?? (options.task as UsageTrackingOptions['task']) } : undefined,
  );
  const abort = new AbortController();
  let timedOut = false;
  const stopWith = (late: boolean) => {
    timedOut = late;
    abort.abort();
  };
  const onClientGone = () => stopWith(false);
  options.signal?.addEventListener('abort', onClientGone);
  let firstTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => stopWith(true), firstTextMs);
  const allTimer = setTimeout(() => stopWith(true), STREAM_MAX_MS);
  let raw = '';
  try {
    for await (const text of provider.stream(options.messages, { signal: abort.signal })) {
      if (abort.signal.aborted) break;
      if (firstTimer) {
        clearTimeout(firstTimer);
        firstTimer = undefined;
      }
      raw += text;
      onText(text);
    }
    if (abort.signal.aborted) throw new Error(timedOut ? 'timed out' : 'client closed');
    return raw;
  } catch (err) {
    if (timedOut) throw new Error('timed out');
    throw err;
  } finally {
    if (firstTimer) clearTimeout(firstTimer);
    clearTimeout(allTimer);
    options.signal?.removeEventListener('abort', onClientGone);
  }
}

/**
 * Stream an answer down the task's model chain. Resolves with the finished (validated) text and the model that
 * wrote it; rejects with an AppError when no model gave a usable answer.
 */
export async function streamAiCall(options: StreamCallOptions): Promise<{ raw: string; result: AiCallResult }> {
  const { service, task, language, requestId = 'unknown', validate } = options;
  const startedAt = options.startedAt ?? Date.now();
  const budgetMs = calcAiTimeout(options.textLength ?? 0, options.toneVariations ?? 1);
  const deadline = startedAt + budgetMs;
  const attemptCapMs = Math.max(MIN_ATTEMPT_MS, Math.round(budgetMs * ATTEMPT_SHARE));
  const chain = streamChain(task, language);
  const plan = planChainCalls(chain);
  const firstProvider = getProviderForModel(chain[0].model);

  let calls = 0;
  let rejected = 0;
  let lastError: unknown;
  // For the request's analytics (request-timings chainCall), as a non-streamed chain call reports it: no hedge.
  let firstAttemptMs: number | null = null;
  let answered: { provider: string; model: string } | null = null;
  try {
    for (let i = 0; i < plan.length; i++) {
      const { model, stepIndex } = plan[i];
      const providerName = getProviderForModel(model) ?? 'openrouter';
      const remainingMs = deadline - Date.now();
      if (remainingMs < MIN_START_MS) break;
      if (options.signal?.aborted) throw new AppError('AI_TIMEOUT', customerMessage('AI_TIMEOUT'), 504);
      calls++;
      let shown = false;
      const callStart = Date.now();
      try {
        const raw = await streamOnce(model, options, Math.min(remainingMs, attemptCapMs), (text) => {
          if (!shown) requestTimings.firstChunk(requestId);
          shown = true;
          options.onText(text);
        }).finally(() => {
          requestTimings.aiCall(requestId, callStart);
          if (calls === 1) firstAttemptMs = Date.now() - callStart;
        });
        if (shown) options.onComplete?.();
        if (validate) {
          try {
            await validate(raw);
          } catch (err) {
            throw new RefusedAnswer(err);
          }
        }
        const result: AiCallResult = { model, provider: providerName, attempts: calls, fallbackUsed: stepIndex > 0 };
        recordAiAnswer({
          task,
          language,
          provider: providerName,
          model,
          attempts: calls,
          fallbackUsed: result.fallbackUsed,
          lastResort: stepIndex === chain.length - 1 && providerName !== firstProvider,
          callMs: Date.now() - callStart,
          elapsedMs: Date.now() - startedAt,
        });
        answered = { provider: providerName, model };
        logger.info(`AI ${service} stream answered`, { request_id: requestId, service, model, chain_attempts: calls, elapsed_ms: Date.now() - startedAt });
        return { raw, result };
      } catch (caught) {
        const isRefused = caught instanceof RefusedAnswer;
        const err = isRefused ? caught.reason : caught;
        if (isRefused) rejected++;
        lastError = err;
        if (err instanceof AppError && err.code === 'AI_BUDGET_EXCEEDED') throw err;
        if (options.signal?.aborted) throw new AppError('AI_TIMEOUT', customerMessage('AI_TIMEOUT'), 504);
        const code = err instanceof AppError ? err.code : parseAiError(err as Error).code;
        recordAiFailure({ task, language, provider: providerName, model, errorCode: isRefused ? 'REJECTED_REPLY' : code, error: err });
        aiFailureMeta.note(requestId, { provider: providerName, model });
        logger.warn(`AI ${service} stream attempt failed`, {
          request_id: requestId,
          service,
          model,
          call: calls,
          rejected_reply: isRefused,
          error_code: code,
          error: (err as Error).message,
        });
        if (shown) options.onReset();
        if (rejected >= MAX_REJECTED_REPLIES) break;
      }
    }
  } finally {
    if (calls > 0) {
      requestTimings.chainCall(requestId, {
        firstProvider: getProviderForModel(plan[0].model) ?? 'openrouter',
        firstModel: plan[0].model,
        firstAttemptMs,
        thresholdMs: null,
        hedgeFired: false,
        hedgeWon: false,
        answeredProvider: answered?.provider ?? null,
        answeredModel: answered?.model ?? null,
      });
    }
  }

  if (lastError instanceof AppError) throw lastError;
  if (lastError) {
    const parsed = parseAiError(lastError as Error);
    throw new AppError(parsed.code, parsed.message, parsed.statusCode);
  }
  throw new AppError('AI_TIMEOUT', customerMessage('AI_TIMEOUT'), 504);
}
