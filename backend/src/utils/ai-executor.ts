/**
 * AI execution utilities - DRY refactoring.
 *
 * Centralizes AI call execution, error handling, and response processing
 * to eliminate duplication across grammar, tone, translation, and content services.
 *
 * Supports task-based routing - different AI models can be used for different tasks.
 */

import type { BaseMessage } from '@langchain/core/messages';
import type { ZodType, ZodTypeDef } from 'zod';
import { getAiProvider, getAiProviderForTask, getAiProviderForModel } from '../providers/ai/ai.factory';
import { AppError } from '../middleware/error.middleware';
import { parseAiError, calcAiTimeout, withAiTimeout, customerMessage } from './ai.error';
import { env } from '../config/env';
import { getModelInfo, getModelForTask, getProviderForModel } from '../config/models';
import type { AiTask, ChainStep } from '../config/models';
import { getModelChain, getPrimaryModel } from '../config/model-routing';
import type { UsageTrackingOptions } from '../providers/ai/usage-tracking.provider';
import logger from './logger';
import { recordAiAnswer, recordAiFailure } from './ai-monitor';
import { aiFailureMeta } from '../analytics/ai-failure-meta';
import { requestTimings, type ChainCallNote } from '../analytics/request-timings';
import { hedgeBudget, hedgeConfig, latencyKey, latencyStats, raceHedged } from './ai-hedge';

/** Fallback model used when primary model fails */
const FALLBACK_MODEL = 'gemini-2.5-flash-lite';

/** Information about the AI model used for a request */
export interface AiModelInfo {
  model: string;
  provider: string;
}

/**
 * Get model info for a given task or default provider.
 * Returns provider and model for logging/meta information.
 */
export function getAiModelInfo(task?: AiTask, language?: string): AiModelInfo {
  if (task) {
    // For English grammar/tone/humanize this is the first model of the chain.
    const modelId = getPrimaryModel(task, language);
    const modelInfo = getModelInfo(modelId);
    return {
      model: modelId,
      provider: modelInfo?.provider ?? env.AI_PROVIDER,
    };
  }

  return {
    provider: env.AI_PROVIDER,
    model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
           env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
           env.ANTHROPIC_MODEL,
  };
}

export interface AiExecutionOptions {
  service: string;
  messages: BaseMessage[];
  textLength?: number;
  toneVariations?: number;
  timeoutMs?: number;
  /**
   * When the request arrived (ms since epoch). The time budget counts from here, so time spent
   * waiting for a free AI slot is not added on top (audit 2026-11-17, API-4). Defaults to now.
   */
  startedAt?: number;
  /** Optional task for task-based model routing (e.g., 'grammar', 'tone', 'translation') */
  task?: AiTask;
  /** Request ID for distributed tracing */
  requestId?: string;
  /** Optional usage tracking options for user-level quota */
  usageOptions?: UsageTrackingOptions;
  /**
   * Language of the text (detected server-side). English grammar/tone/humanize requests
   * run through the English model chain; everything else uses the task's default model.
   */
  language?: string;
  /**
   * Checks the model's reply. Throw to reject it: inside the model chain a rejected reply
   * counts as a failed attempt, so the next attempt or model gets a turn (for example when a
   * model returns broken JSON). Ignored outside the chain.
   */
  validate?: (rawResponse: string) => void | Promise<void>;
  /** Called once with the model that actually answered (it may be a fallback). */
  onResult?: (result: AiCallResult) => void;
}

/** Which model answered a request, and how much it took to get there. */
export interface AiCallResult {
  model: string;
  provider: string;
  /** Calls made, failed ones included. 1 means the first model answered first time. */
  attempts: number;
  /** True when a model other than the first of the chain answered. */
  fallbackUsed: boolean;
}

// -- Model chain -------------------------------------------------------------
// The whole chain shares ONE deadline (calcAiTimeout, at most 25 s: Heroku cuts requests at 30 s).
// A single attempt may use at most CHAIN_ATTEMPT_SHARE of it, so a hung model cannot starve
// the fallbacks, and no attempt starts when less than CHAIN_MIN_START_MS is left.
const CHAIN_ATTEMPT_SHARE = 0.4;
const CHAIN_MIN_ATTEMPT_MS = 4_000;
const CHAIN_MIN_START_MS = 1_500;
/** The single-model path: the least time a call gets, even when queueing used up most of the budget. */
const MIN_CALL_MS = 4_000;

// Every call is billed, so one request pays for at most MAX_CALLS_PER_REQUEST of them, and at most
// MAX_REJECTED_REPLIES replies that `validate` rejected: a reply that is not the JSON we asked for
// (for example after "reply only OK" hidden in the user's text) will usually fool the next model
// too (security audit 2026-11-04, BE-8).
export const MAX_CALLS_PER_REQUEST = 3;
export const MAX_REJECTED_REPLIES = 2;

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** A reply `validate` refused, as opposed to a provider error or timeout. */
class RejectedReply extends Error {
  constructor(readonly reason: unknown) {
    super((reason as Error)?.message ?? 'reply rejected');
  }
}

/**
 * The models a chain calls, in order, within MAX_CALLS_PER_REQUEST: the first calls go down the
 * chain as configured, and the last one is kept for the chain's last step (the last resort on
 * another provider), so an OpenRouter outage still reaches Gemini.
 */
export function planChainCalls(chain: readonly ChainStep[], max = MAX_CALLS_PER_REQUEST): { model: string; stepIndex: number }[] {
  const all = chain.flatMap((step, stepIndex) => Array.from({ length: step.attempts }, () => ({ model: step.model, stepIndex })));
  if (all.length <= max) return all;
  return [...all.slice(0, max - 1), all[all.length - 1]];
}

/** Errors that no other model can fix (the server-wide AI budget is spent): stop at once. */
function isChainStopper(err: unknown): boolean {
  return err instanceof AppError && err.code === 'AI_BUDGET_EXCEEDED';
}

/**
 * The planned call a hedge may use: the first one after the first call whose model differs from the
 * first call's (a second call to the same pinned host would most likely be just as slow). -1: none.
 */
export function hedgeIndex(plan: readonly { model: string }[]): number {
  if (plan.length < 2) return -1;
  return plan.findIndex((p, i) => i > 0 && p.model !== plan[0].model);
}

/** A promise with its resolve function outside, so the hedge race can tell usage callbacks who won. */
function decided<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

/**
 * Run a request through a chain of models: each step is tried `attempts` times, then the next
 * step gets a turn, within the per-request caps above (see planChainCalls). A failure is anything
 * that stops us getting a usable reply: a provider error, a timeout, an empty or rejected reply
 * (see `validate`).
 *
 * Hedging (AI_HEDGE_ENABLED, off by default; utils/ai-hedge.ts, backend/docs/AI-HEDGING.md): when the
 * first call has not answered within its "slow" threshold, the next planned call on another model
 * starts as well, and the first valid answer wins (the other call is aborted). The hedge uses one of
 * the planned calls, so MAX_CALLS_PER_REQUEST still holds. If both fail, the chain goes on as before.
 */
async function executeAiChain(options: AiExecutionOptions, chain: ChainStep[]): Promise<string> {
  const {
    service,
    messages,
    textLength = 0,
    toneVariations = 1,
    timeoutMs: providedTimeout,
    task,
    requestId = 'unknown',
    usageOptions,
    language,
    validate,
    onResult,
  } = options;

  const startTime = options.startedAt ?? Date.now();
  const totalTimeoutMs = providedTimeout || calcAiTimeout(textLength, toneVariations);
  const deadline = startTime + totalTimeoutMs;
  const attemptCapMs = Math.max(CHAIN_MIN_ATTEMPT_MS, Math.round(totalTimeoutMs * CHAIN_ATTEMPT_SHARE));
  const retryDelayMs = Math.max(0, parseInt(env.AI_CHAIN_RETRY_DELAY_MS, 10) || 0);

  logger.info(`AI ${service} chain started`, {
    request_id: requestId,
    service,
    task: task ?? 'default',
    chain: chain.map(c => `${c.model} x${c.attempts}`),
    total_timeout_ms: totalTimeoutMs,
  });

  const plan = planChainCalls(chain);
  const hedgeCfg = hedgeConfig();
  const latKey = plan.length ? latencyKey(task, plan[0].model, textLength) : '';
  let calls = 0;
  let rejected = 0;
  let lastError: unknown;

  /** What this chain call reports to the request's analytics (request-timings.ts chainCall). */
  const note: ChainCallNote | null = plan.length
    ? {
        firstProvider: getProviderForModel(plan[0].model) ?? 'openrouter',
        firstModel: plan[0].model,
        firstAttemptMs: null,
        thresholdMs: null,
        hedgeFired: false,
        hedgeWon: false,
        answeredProvider: null,
        answeredModel: null,
      }
    : null;
  const report = (): void => {
    if (note) requestTimings.chainCall(requestId, note);
  };

  /** User-quota tracking for one call; in a hedge race only the winner's usage reaches the user. */
  const usageFor = (gate?: { promise: Promise<string | null>; me: string }): UsageTrackingOptions | undefined => {
    if (!usageOptions) return undefined;
    const base = { ...usageOptions, task: usageOptions.task ?? (task as UsageTrackingOptions['task']) };
    const original = usageOptions.onTokenUsage;
    if (!gate || !original) return base;
    return {
      ...base,
      onTokenUsage: async usage => {
        const winner = await gate.promise;
        // The loser's tokens are ours, not the user's. With no winner (both failed) every reply that
        // came back is counted, as for any failed attempt today.
        if (winner === gate.me || winner === null) await original(usage);
      },
    };
  };

  /**
   * One model call: provider, time limit, abort, validate. Rejects with RejectedReply on a refused reply.
   * `callMs` is the provider call alone (not `validate`), as the monitor has always measured it.
   */
  const attempt = async (
    model: string,
    timeoutMs: number,
    abort: AbortController,
    usage?: UsageTrackingOptions,
  ): Promise<{ rawResponse: string; callMs: number }> => {
    const provider = getAiProviderForModel(model, usage);
    const callStart = Date.now();
    const rawResponse = await withAiTimeout(provider.invoke(messages, { signal: abort.signal }), timeoutMs, abort)
      .finally(() => requestTimings.aiCall(requestId, callStart));
    const callMs = Date.now() - callStart;
    if (validate) {
      try {
        await validate(rawResponse);
      } catch (err) {
        throw new RejectedReply(err);
      }
    }
    return { rawResponse, callMs };
  };

  const succeed = (model: string, stepIndex: number, rawResponse: string, callMs: number, attemptStart: number, hedge?: { fired: boolean; won: boolean }): string => {
    const providerName = getProviderForModel(model) ?? 'openrouter';
    const result: AiCallResult = {
      model,
      provider: providerName,
      attempts: calls,
      fallbackUsed: stepIndex > 0,
    };
    logger.info(`AI ${service} chain answered`, {
      request_id: requestId,
      service,
      task: task ?? 'default',
      provider: providerName,
      model,
      chain_step: stepIndex + 1,
      chain_attempts: calls,
      fallback_used: result.fallbackUsed,
      ...(hedge ? { hedge_fired: hedge.fired, hedge_won: hedge.won } : {}),
      attempt_ms: Date.now() - attemptStart,
      elapsed_ms: Date.now() - startTime,
      response_length: rawResponse.length,
    });
    recordAiAnswer({
      task,
      language,
      provider: providerName,
      model,
      attempts: calls,
      fallbackUsed: result.fallbackUsed,
      lastResort: stepIndex === chain.length - 1 && providerName !== getProviderForModel(chain[0].model),
      callMs,
      elapsedMs: Date.now() - startTime,
      ...(hedge ? { hedgeFired: hedge.fired, hedgeWon: hedge.won } : {}),
    });
    if (note) {
      note.answeredProvider = providerName;
      note.answeredModel = model;
    }
    report();
    onResult?.(result);
    return rawResponse;
  };

  /**
   * Logs and records one failed call. Throws when the chain must stop at once (our AI budget), unless
   * `answered`: the other call of a hedge race already has a valid reply, which the user gets.
   */
  const failed = (
    model: string,
    stepIndex: number,
    caught: unknown,
    attemptStart: number,
    willTryNext: () => boolean,
    answered = false,
  ): void => {
    const providerName = getProviderForModel(model) ?? 'openrouter';
    const isRejected = caught instanceof RejectedReply;
    const err = isRejected ? caught.reason : caught;
    if (isRejected) rejected++;
    lastError = err;
    const code = err instanceof AppError ? err.code : parseAiError(err as Error).code;

    logger.warn(`AI ${service} chain attempt failed`, {
      request_id: requestId,
      service,
      task: task ?? 'default',
      provider: providerName,
      model,
      chain_step: stepIndex + 1,
      call: calls,
      of_calls: plan.length,
      rejected_reply: isRejected,
      error: (err as Error).message,
      error_code: code,
      attempt_ms: Date.now() - attemptStart,
      will_try_next: willTryNext(),
    });

    // Our own budget limit is not the provider failing. It stops the chain only when no reply exists:
    // a hedge refused by its provider's budget must not throw away the first model's answer.
    if (isChainStopper(err)) {
      if (answered) return;
      report();
      throw err;
    }
    recordAiFailure({
      task,
      language,
      provider: providerName,
      model,
      errorCode: isRejected ? 'REJECTED_REPLY' : code,
      error: err,
    });
    aiFailureMeta.note(requestId, { provider: providerName, model });
  };

  for (let i = 0; i < plan.length; i++) {
    const { model, stepIndex } = plan[i];
    const remainingMs = deadline - Date.now();
    if (remainingMs < CHAIN_MIN_START_MS) {
      logger.warn(`AI ${service} chain out of time`, {
        request_id: requestId,
        service,
        calls,
        next_model: model,
        elapsed_ms: Date.now() - startTime,
      });
      break;
    }

    calls++;
    const attemptTimeoutMs = Math.min(remainingMs, attemptCapMs);
    const attemptStart = Date.now();
    const hedgeAt = i === 0 && hedgeCfg.enabled ? hedgeIndex(plan) : -1;

    if (hedgeAt > 0) {
      // ── First call, hedging on: race it against the next planned model after the threshold. ──
      const hedgeStep = plan[hedgeAt];
      const thresholdMs = latencyStats.thresholdFor(latKey, attemptTimeoutMs, hedgeCfg);
      hedgeBudget.noteRequest(hedgeCfg);
      if (note) note.thresholdMs = thresholdMs;
      const gate = decided<string | null>();
      let hedgeStart = 0;

      const race = await raceHedged<{ rawResponse: string; callMs: number }>({
        first: ctl => attempt(model, attemptTimeoutMs, ctl, usageFor({ promise: gate.promise, me: 'first' })),
        second: ctl => attempt(
          hedgeStep.model,
          Math.max(1, Math.min(deadline - Date.now(), attemptCapMs)),
          ctl,
          usageFor({ promise: gate.promise, me: 'second' }),
        ),
        thresholdMs,
        // Checked at the threshold: enough time left to matter, and the budget has a token.
        mayHedge: () => deadline - Date.now() >= hedgeCfg.minRemainingMs && hedgeBudget.tryTake(hedgeCfg),
        onHedgeStart: () => {
          calls++;
          hedgeStart = Date.now();
          logger.info(`AI ${service} chain hedge started`, {
            request_id: requestId,
            service,
            task: task ?? 'default',
            first_model: model,
            hedge_model: hedgeStep.model,
            threshold_ms: thresholdMs,
          });
        },
      });
      gate.resolve(race.winner);

      // The first call's time feeds its threshold. When the hedge won, the first call was still running:
      // its time so far is a lower bound, kept so slow spells stay in the window.
      if (race.first.ok) latencyStats.record(latKey, race.first.value.callMs);
      else if (race.first.aborted) latencyStats.record(latKey, race.first.ms);
      if (note) {
        // Same measure as with hedging off: the provider call alone when it answered.
        note.firstAttemptMs = race.first.ok ? race.first.value.callMs : race.first.ms;
        note.hedgeFired = race.hedgeFired;
        note.hedgeWon = race.winner === 'second';
      }

      // A call that really failed while the other one answered is still a provider failure to record.
      const always = (): boolean => true;
      if (race.winner === 'first' && race.second && !race.second.ok && !race.second.aborted) {
        failed(hedgeStep.model, hedgeStep.stepIndex, race.second.error, hedgeStart, always, true);
      }
      if (race.winner === 'second' && !race.first.ok && !race.first.aborted) {
        failed(model, stepIndex, race.first.error, attemptStart, always, true);
      }

      if (race.winner === 'first' && race.value) {
        const { rawResponse, callMs } = race.value;
        return succeed(model, stepIndex, rawResponse, callMs, attemptStart, { fired: race.hedgeFired, won: false });
      }
      if (race.winner === 'second' && race.value) {
        const { rawResponse, callMs } = race.value;
        return succeed(hedgeStep.model, hedgeStep.stepIndex, rawResponse, callMs, hedgeStart, { fired: true, won: true });
      }

      // Every call that started failed. The hedge used its planned call: take it off the plan.
      if (race.hedgeFired) plan.splice(hedgeAt, 1);
      const hasMore = (): boolean => i < plan.length - 1 && rejected < MAX_REJECTED_REPLIES;
      if (!race.first.ok) failed(model, stepIndex, race.first.error, attemptStart, hasMore);
      if (race.second && !race.second.ok) failed(hedgeStep.model, hedgeStep.stepIndex, race.second.error, hedgeStart, hasMore);
      if (!hasMore()) break;
      if (retryDelayMs > 0 && deadline - Date.now() > retryDelayMs + CHAIN_MIN_START_MS) {
        await sleep(retryDelayMs);
      }
      continue;
    }

    // ── One call at a time (hedging off, or a later call of the chain). ──
    try {
      const abort = new AbortController();
      const { rawResponse, callMs } = await attempt(model, attemptTimeoutMs, abort, usageFor());
      if (i === 0) {
        // Kept warm even while hedging is off, so turning it on starts from real numbers.
        latencyStats.record(latKey, callMs);
        if (note) note.firstAttemptMs = callMs;
      }
      return succeed(model, stepIndex, rawResponse, callMs, attemptStart);
    } catch (caught) {
      if (i === 0 && note) note.firstAttemptMs = Date.now() - attemptStart;
      const hasMore = (): boolean => i < plan.length - 1 && rejected < MAX_REJECTED_REPLIES;
      failed(model, stepIndex, caught, attemptStart, hasMore);
      if (!hasMore()) break;

      if (retryDelayMs > 0 && deadline - Date.now() > retryDelayMs + CHAIN_MIN_START_MS) {
        await sleep(retryDelayMs);
      }
    }
  }

  logger.error(`AI ${service} chain exhausted`, {
    request_id: requestId,
    service,
    task: task ?? 'default',
    calls,
    elapsed_ms: Date.now() - startTime,
    error: lastError ? (lastError as Error).message : 'no attempt was made',
  });
  report();

  if (lastError instanceof AppError) throw lastError;
  if (lastError) {
    const parsed = parseAiError(lastError as Error);
    throw new AppError(parsed.code, parsed.message, parsed.statusCode);
  }
  throw new AppError('AI_TIMEOUT', customerMessage('AI_TIMEOUT'), 504);
}

/**
 * Sanitize message content for logging (truncate long content).
 */
function sanitizeMessageContent(content: string, maxLength = 200): string {
  if (content.length <= maxLength) return content;
  return content.slice(0, maxLength) + '...';
}

/**
 * Execute an AI call with standardized error handling and logging.
 * Supports task-based routing when a task is provided.
 *
 * Features:
 * - Request ID propagation for distributed tracing
 * - Detailed request/response logging
 * - Fallback to gemini-2.5-flash-lite on primary model failure
 * - Enhanced error messages in development
 */
export async function executeAiCall(
  options: AiExecutionOptions
): Promise<string> {
  const {
    service,
    messages,
    textLength = 0,
    toneVariations = 1,
    timeoutMs: providedTimeout,
    task,
    requestId = 'unknown',
    usageOptions,
    language,
    onResult,
  } = options;

  // English grammar / tone / humanize: the model chain (see config/model-routing.ts).
  const chain = getModelChain(task, language);
  if (chain) return executeAiChain(options, chain);

  const startTime = options.startedAt ?? Date.now();
  const isDevelopment = env.NODE_ENV === 'development';

  // Use task-based routing if task is specified, otherwise use default provider
  // Pass usage options for user-level quota tracking
  const provider = task
    ? getAiProviderForTask(task, usageOptions)
    : getAiProvider();

  // Determine model info for logging
  let providerName: string;
  let modelId: string;

  if (task) {
    modelId = getModelForTask(task);
    const modelInfo = getModelInfo(modelId);
    providerName = modelInfo?.provider ?? env.AI_PROVIDER;
  } else {
    providerName = env.AI_PROVIDER;
    modelId = env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
              env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
              env.ANTHROPIC_MODEL;
  }

  // Use calculated timeout (no multiplier - fast models don't need it), counted from arrival: what
  // was spent queueing for an AI slot is taken off (API-4). At least MIN_CALL_MS is left for the call.
  const timeoutMs = Math.max(
    MIN_CALL_MS,
    (providedTimeout || calcAiTimeout(textLength, toneVariations)) - (Date.now() - startTime),
  );

  // Log message preview for debugging
  const messagePreview = messages.map(m => ({
    type: m.constructor.name,
    content_preview: sanitizeMessageContent(String(m.content)),
  }));

  logger.info(`AI ${service} request started`, {
    request_id: requestId,
    service,
    provider: providerName,
    model: modelId,
    task: task ?? 'default',
    text_length: textLength,
    tone_variations: toneVariations,
    timeout_ms: timeoutMs,
    message_count: messages.length,
    messages: isDevelopment ? messagePreview : undefined,
  });

  let rawResponse: string;
  /** Set when the primary failed and FALLBACK_MODEL answered instead. */
  let usedFallback = false;
  /** When the call that answered started (the fallback's, if it answered). */
  let callStart = Date.now();
  try {
    const abort = new AbortController();
    rawResponse = await withAiTimeout(provider.invoke(messages, { signal: abort.signal }), timeoutMs, abort)
      .finally(() => requestTimings.aiCall(requestId, callStart));

    // Log response preview
    const responsePreview = sanitizeMessageContent(rawResponse, 500);
    logger.info(`AI ${service} response received`, {
      request_id: requestId,
      service,
      task: task ?? 'default',
      provider: providerName,
      model: modelId,
      response_length: rawResponse.length,
      response_preview: isDevelopment ? responsePreview : undefined,
    });

  } catch (err) {
    const parsed = parseAiError(err as Error);
    const elapsedMs = Date.now() - startTime;

    if (!isChainStopper(err)) {
      recordAiFailure({ task, language, provider: providerName, model: modelId, errorCode: parsed.code, error: err });
    }
    aiFailureMeta.note(requestId, { provider: providerName, model: modelId });

    logger.error(`AI provider error in ${service}`, {
      request_id: requestId,
      service,
      task: task ?? 'default',
      error: (err as Error).message,
      error_code: parsed.code,
      provider: providerName,
      model: modelId,
      text_length: textLength,
      timeout_ms: timeoutMs,
      elapsed_ms: elapsedMs,
      stack: isDevelopment ? (err as Error).stack : undefined,
    });

    // If not using fallback and error is a provider error, attempt fallback
    const shouldAttemptFallback =
      env.AI_FALLBACK_ENABLED &&
      task !== undefined &&
      providerName !== 'gemini' &&
      (parsed.code === 'AI_PROVIDER_ERROR' ||
       parsed.code === 'AI_QUOTA_EXCEEDED' ||
       parsed.code === 'AI_UNAVAILABLE');

    if (shouldAttemptFallback) {
      logger.warn(`Attempting fallback to ${FALLBACK_MODEL} for ${service}`, {
        request_id: requestId,
        original_provider: providerName,
        original_model: modelId,
        original_error: parsed.code,
      });

      try {
        const fallbackProvider = getAiProviderForModel(FALLBACK_MODEL);
        const fallbackAbort = new AbortController();
        callStart = Date.now();
        rawResponse = await withAiTimeout(fallbackProvider.invoke(messages, { signal: fallbackAbort.signal }), timeoutMs, fallbackAbort)
          .finally(() => requestTimings.aiCall(requestId, callStart));

        usedFallback = true;

        const responsePreview = sanitizeMessageContent(rawResponse, 500);
        logger.info(`AI ${service} fallback response received`, {
          request_id: requestId,
          service,
          task,
          provider: 'gemini',
          model: FALLBACK_MODEL,
          response_length: rawResponse.length,
          response_preview: isDevelopment ? responsePreview : undefined,
        });

      } catch (fallbackErr) {
        if (!isChainStopper(fallbackErr)) {
          recordAiFailure({
            task,
            language,
            provider: 'gemini',
            model: FALLBACK_MODEL,
            errorCode: parseAiError(fallbackErr as Error).code,
            error: fallbackErr,
          });
        }
        aiFailureMeta.note(requestId, { provider: 'gemini', model: FALLBACK_MODEL });

        logger.error(`AI fallback also failed for ${service}`, {
          request_id: requestId,
          service,
          task,
          fallback_error: (fallbackErr as Error).message,
          stack: isDevelopment ? (fallbackErr as Error).stack : undefined,
        });

        throw new AppError(parsed.code, parsed.message, parsed.statusCode);
      }
    } else {
      throw new AppError(parsed.code, parsed.message, parsed.statusCode);
    }
  }

  const elapsedMs = Date.now() - startTime;
  logger.info(`AI ${service} completed`, {
    request_id: requestId,
    service,
    task: task ?? 'default',
    provider: providerName,
    model: modelId,
    elapsed_ms: elapsedMs,
  });

  recordAiAnswer({
    task,
    language,
    provider: usedFallback ? 'gemini' : providerName,
    model: usedFallback ? FALLBACK_MODEL : modelId,
    attempts: usedFallback ? 2 : 1,
    fallbackUsed: usedFallback,
    lastResort: usedFallback,
    callMs: Date.now() - callStart,
    elapsedMs,
  });

  onResult?.({ model: modelId, provider: providerName, attempts: 1, fallbackUsed: false });

  return rawResponse;
}

/**
 * Clean AI JSON response by removing markdown code blocks.
 */
export function cleanAiJsonResponse(raw: string): string {
  return raw
    .replace(/^```(?:json)?\n?/, '')
    .replace(/\n?```$/, '')
    .trim();
}

/**
 * Parse AI JSON response with error handling.
 *
 * With a `schema` (see utils/ai-output.ts) the parsed reply must also have the task's shape; a
 * reply that is JSON but not that shape is AI_INVALID_RESPONSE (502). Either error inside the
 * model chain's `validate` counts as a rejected reply, and nothing is cached.
 */
export async function parseAiJson<T>(
  parser: { parse: (text: string) => Promise<unknown> | unknown },
  cleaned: string,
  serviceName: string,
  requestId?: string,
): Promise<T>;
export async function parseAiJson<T>(
  parser: { parse: (text: string) => Promise<unknown> | unknown },
  cleaned: string,
  serviceName: string,
  requestId: string,
  schema: ZodType<T, ZodTypeDef, unknown>,
): Promise<T>;
export async function parseAiJson<T>(
  parser: { parse: (text: string) => Promise<unknown> | unknown },
  cleaned: string,
  serviceName: string,
  requestId = 'unknown',
  schema?: ZodType<T, ZodTypeDef, unknown>,
): Promise<T> {
  const isDevelopment = env.NODE_ENV === 'development';

  logger.debug(`Parsing JSON response for ${serviceName}`, {
    request_id: requestId,
    service: serviceName,
    response_length: cleaned.length,
    input_preview: isDevelopment ? cleaned.slice(0, 300) : undefined,
  });

  let result: unknown;
  try {
    result = await parser.parse(cleaned);
    logger.debug(`JSON parse successful for ${serviceName}`, {
      request_id: requestId,
      service: serviceName,
    });
  } catch (err) {
    logger.error(`${serviceName} response JSON parse failed`, {
      request_id: requestId,
      service: serviceName,
      response_length: cleaned.length,
      input_preview: isDevelopment ? cleaned.slice(0, 500) : undefined,
      error: (err as Error).message,
      stack: isDevelopment ? (err as Error).stack : undefined,
    });
    // The real cause stays in the dev-only log above; the user only gets the error type.
    throw new AppError('AI_PROVIDER_ERROR', customerMessage('AI_PROVIDER_ERROR'), 502);
  }

  if (!schema) return result as T;

  const checked = schema.safeParse(result);
  if (!checked.success) {
    // Paths and messages only: they name fields, never the reply's text.
    logger.warn(`${serviceName} response has the wrong shape`, {
      request_id: requestId,
      service: serviceName,
      response_length: cleaned.length,
      issues: checked.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).slice(0, 5),
    });
    throw new AppError('AI_INVALID_RESPONSE', customerMessage('AI_INVALID_RESPONSE'), 502);
  }
  return checked.data;
}
