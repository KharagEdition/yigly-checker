/**
 * Server events for refusals and failures (docs/analytics/ANALYTICS-PLAN.md §5), read from the
 * response once it is sent, so every place that refuses a request is covered without code there:
 *
 * - `word_limit_reached`: 429 WORD_LIMIT_REACHED (word-quota.middleware). Props: area, scope
 *   (`words`, `extras` or `fair_use`), plan.
 * - `rate_limited`: any other 429 (the per-IP, per-user, quick, free-try, events and feedback
 *   limiters). Props: area, code.
 * - `blocked_request`: 403 ACCOUNT_SUSPENDED (blocklist.middleware). Props: area, code.
 * - `ai_failed`: an AI_* error, or a grammar check answered by the rules because the AI failed
 *   (`fallback: 'rules'`). Props: area, feature, error_code, provider, model (the last one tried,
 *   from analytics/ai-failure-meta.ts).
 *
 * Codes and names only: never text, never the path's ids. Refusals are noted at most once a minute
 * per user (or per IP when signed out; the IP is only a key in memory here, never recorded), so a
 * script hammering the API cannot turn into a flood of rows. User fields follow the analytics
 * consent rule (analytics/user-context.ts). Mounted on /v1 before the rate limiter.
 */
import type { Request, Response, NextFunction } from 'express';
import { analytics } from '../analytics/analytics.service';
import { userFields } from '../analytics/user-context';
import { aiFailureMeta } from '../analytics/ai-failure-meta';
import type { ServerEventName } from '../analytics/event-names';

const THROTTLE_MS = 60_000;
const MAX_THROTTLE_KEYS = 10_000;
/** Insertion-ordered: the first key is the oldest. */
const lastNoted = new Map<string, number>();

/** Locals key a controller sets with the AI's error code when it answered without the AI. */
export const AI_ERROR_CODE_LOCAL = 'aiErrorCode';

function str(v: unknown, max = 40): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
}

/** "/v1/grammar/check-v2" -> "grammar". Only the first segment: later ones may be ids. */
export function areaOf(path: string): string | null {
  const first = path.split('?')[0].split('/').filter(Boolean)[1];
  return first && /^[a-z][a-z0-9-]{0,23}$/.test(first) ? first : null;
}

/** "/v1/try/grammar" -> "try_grammar", "/v1/grammar/check" -> "grammar" (as api_request's `feature`). */
function featureOf(path: string): string | null {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  const area = areaOf(path);
  return area === 'try' && parts[2] && /^[a-z]{1,24}$/.test(parts[2]) ? `try_${parts[2]}` : area;
}

/** True the first time this key is seen in a minute (refusals only; failures are always noted). */
function firstThisMinute(key: string): boolean {
  const now = Date.now();
  const last = lastNoted.get(key);
  if (last !== undefined && now - last < THROTTLE_MS) return false;
  lastNoted.delete(key);
  lastNoted.set(key, now);
  while (lastNoted.size > MAX_THROTTLE_KEYS) lastNoted.delete(lastNoted.keys().next().value as string);
  return true;
}

interface ErrorBody {
  error?: { code?: unknown; details?: { scope?: unknown; plan?: unknown; limit?: unknown } };
  data?: { fallback?: unknown };
}

/** Which event this response is, with its props, or null. Pure: exported for tests. */
export function classify(
  status: number,
  body: unknown,
  path: string,
  aiErrorCode: unknown,
): { event: ServerEventName; props: Record<string, unknown>; refusal: boolean } | null {
  const b = (body ?? {}) as ErrorBody;
  const code = str(b.error?.code);
  const area = areaOf(path);
  if (status === 429 && code === 'WORD_LIMIT_REACHED') {
    const d = b.error?.details ?? {};
    // extras: the extra-tools allowance; a null limit is an unlimited plan's daily fair-use cap.
    const scope = d.scope === 'extras' ? 'extras' : d.limit === null ? 'fair_use' : 'words';
    return { event: 'word_limit_reached', props: { area, scope, plan: str(d.plan) }, refusal: true };
  }
  if (status === 429) return { event: 'rate_limited', props: { area, code }, refusal: true };
  if (status === 403 && code === 'ACCOUNT_SUSPENDED') {
    return { event: 'blocked_request', props: { area, code }, refusal: true };
  }
  const fellBack = status < 400 && b.data?.fallback === 'rules';
  // A streamed answer (status already 200, no JSON body) that failed notes its AI error code in res.locals.
  const streamFailed = status < 400 && Boolean(str(aiErrorCode)?.startsWith('AI_'));
  if ((code && code.startsWith('AI_')) || fellBack || streamFailed) {
    return {
      event: 'ai_failed',
      props: { area, feature: featureOf(path), error_code: code ?? str(aiErrorCode), answered_by_rules: fellBack },
      refusal: false,
    };
  }
  return null;
}

export function serverEvents(req: Request, res: Response, next: NextFunction): void {
  let responseBody: unknown;
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    responseBody = body;
    return json(body);
  };

  res.on('finish', () => {
    // Always take the note, so a request that a later model answered leaves nothing behind.
    const failure = aiFailureMeta.take(req.id);
    if (!analytics.enabled()) return;
    const path = req.originalUrl.split('?')[0];
    const found = classify(res.statusCode, responseBody, path, res.locals?.[AI_ERROR_CODE_LOCAL]);
    if (!found) return;
    const uid = req.user?.uid;
    if (found.refusal && !firstThisMinute(`${found.event}:${found.props.code ?? ''}:${uid ?? req.ip ?? 'unknown'}`)) return;
    const props =
      found.event === 'ai_failed'
        ? { ...found.props, provider: failure?.provider ?? null, model: failure?.model ?? null }
        : found.props;
    void userFields(uid).then((user) =>
      analytics.track({ ...user, event: found.event, request_id: req.id ?? null, props: { ...props, signed_in: Boolean(uid) } }),
    );
  });
  next();
}

export function _clearServerEventsForTests(): void {
  lastNoted.clear();
}
