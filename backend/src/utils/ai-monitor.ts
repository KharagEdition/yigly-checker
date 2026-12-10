/**
 * Makes a broken AI provider visible.
 *
 * Fallbacks keep users answered when a provider fails, which also hides the failure: from
 * 2026-11-05 to 2026-11-26 every OpenRouter call returned 401 and Gemini answered instead. The
 * logger is silent in production (utils/logger.ts), so the signal goes elsewhere:
 *
 *   - New Relic custom events `AiAnswer` (who answered) and `AiFailure` (who failed, and how);
 *   - one fixed sentence in the Heroku logs when a provider refuses our account.
 *
 * Alert conditions and queries: docs/engineering/AI-PROVIDER-MONITORING.md
 *
 * PRIVACY: only our own model names, task names, error codes and durations. Never a prompt, a reply, an error
 * message (providers can echo the request in it), a user id or a request id.
 */

import { lifecycleLog } from './logger';

type Attributes = Record<string, string | number | boolean>;

/** HTTP statuses that mean the provider refuses us: bad key (401), no credit (402), forbidden (403). */
const REFUSED_STATUSES = [401, 402, 403];
/** Gemini answers a bad key with 400, so the status alone does not show it. */
const BAD_KEY_MESSAGE = /api_key_invalid|api[ _]key[ _](not valid|invalid)/i;
/** The Heroku log line is printed at most once per provider in this window. */
export const REFUSED_LOG_INTERVAL_MS = 10 * 60_000;

const lastRefusedLog = new Map<string, number>();

function record(eventType: 'AiAnswer' | 'AiFailure', attributes: Attributes): void {
  try {
    // Required here, not imported: server.ts must load the agent before any app code.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const newrelic = require('newrelic') as { recordCustomEvent(type: string, attrs: Attributes): void };
    newrelic.recordCustomEvent(eventType, attributes);
  } catch {
    // Monitoring must never fail a request.
  }
}

/** The detected language, reduced to the values routing cares about. */
function languageGroup(language?: string): string {
  return language === 'en' || language === 'bo' ? language : 'other';
}

export interface AiAnswerSignal {
  task?: string;
  language?: string;
  provider: string;
  model: string;
  /** Calls made for the request, failed ones included. */
  attempts: number;
  /** A model other than the first choice answered. */
  fallbackUsed: boolean;
  /** The first choice's provider failed and another provider (the last resort) answered. */
  lastResort: boolean;
  /** How long the call that answered took (ms): the provider's share of the request. */
  callMs?: number;
  /** From the request's start to this answer (ms), failed attempts and queueing included. */
  elapsedMs?: number;
  /** A hedged second attempt started (timeout plan Step 2); set only when hedging is on. */
  hedgeFired?: boolean;
  /** The hedge answered first. */
  hedgeWon?: boolean;
}

export function recordAiAnswer(signal: AiAnswerSignal): void {
  record('AiAnswer', {
    task: signal.task ?? 'default',
    language: languageGroup(signal.language),
    provider: signal.provider,
    model: signal.model,
    attempts: signal.attempts,
    fallbackUsed: signal.fallbackUsed,
    lastResort: signal.lastResort,
    ...(signal.callMs !== undefined ? { callMs: Math.max(0, Math.round(signal.callMs)) } : {}),
    ...(signal.elapsedMs !== undefined ? { elapsedMs: Math.max(0, Math.round(signal.elapsedMs)) } : {}),
    ...(signal.hedgeFired !== undefined ? { hedgeFired: signal.hedgeFired } : {}),
    ...(signal.hedgeWon !== undefined ? { hedgeWon: signal.hedgeWon } : {}),
  });
}

export interface AiFailureSignal {
  task?: string;
  language?: string;
  provider: string;
  model: string;
  /** Our own error code (utils/ai.error.ts) or REJECTED_REPLY. */
  errorCode: string;
  /** The thrown error. Only its numeric HTTP status leaves this module. */
  error: unknown;
}

export function recordAiFailure(signal: AiFailureSignal): void {
  const rawStatus = (signal.error as { status?: unknown } | null | undefined)?.status;
  const httpStatus = typeof rawStatus === 'number' ? rawStatus : undefined;
  const refused =
    signal.errorCode !== 'REJECTED_REPLY' &&
    ((httpStatus !== undefined && REFUSED_STATUSES.includes(httpStatus)) ||
      BAD_KEY_MESSAGE.test(String((signal.error as Error | undefined)?.message ?? '')));

  record('AiFailure', {
    task: signal.task ?? 'default',
    language: languageGroup(signal.language),
    provider: signal.provider,
    model: signal.model,
    errorCode: signal.errorCode,
    refused,
    ...(httpStatus !== undefined ? { httpStatus } : {}),
  });

  if (!refused) return;
  const now = Date.now();
  if (now - (lastRefusedLog.get(signal.provider) ?? -Infinity) < REFUSED_LOG_INTERVAL_MS) return;
  lastRefusedLog.set(signal.provider, now);
  // Constant text apart from our own provider name and a status number.
  lifecycleLog(
    `AI provider ${signal.provider} refused our account (HTTP ${httpStatus ?? 'unknown'}): check its API key and credit`,
    'error',
  );
}
