/**
 * Emits one `api_request` analytics event per call to an AI feature (grammar, tone,
 * translation, humanize, content, free try), after the response is sent.
 *
 * Records what was asked and how it went — feature, status, latency (and its stages), text length,
 * language, tone/voice, model and provider, words charged, fix count, engine, cache hit —
 * never the text itself.
 *
 * Also remembers the model/provider/languages per request id for a while (requestMeta),
 * so feedback sent later about this response is stored with the model that really answered.
 */
import type { Request, Response, NextFunction } from 'express';
import { analytics } from '../analytics/analytics.service';
import { userFields } from '../analytics/user-context';
import { requestMeta } from '../analytics/request-meta';
import { eventContextFields } from '../safety/request-context';
import { requestTimings } from '../analytics/request-timings';

const TRACKED = /^\/v1\/(grammar|tone|translation|humanize|content|reply|assist|try)(\/|$)/;

function feature(path: string): string {
  // "/v1/try/grammar" -> "try_grammar", "/v1/grammar/check" -> "grammar"
  const parts = path.split('/').filter(Boolean); // ["v1", "try", "grammar"]
  return parts[1] === 'try' && parts[2] ? `try_${parts[2]}` : parts[1];
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length <= 40 ? v : null;
}

/** The AI meta of the response: set by the route in res.locals, or the `meta` in the JSON body. */
function aiMeta(res: Response, body: unknown): { model: string | null; provider: string | null } {
  const fromLocals = res.locals.aiMeta as { model?: unknown; provider?: unknown } | undefined;
  const data = (body as { data?: { meta?: { model?: unknown; provider?: unknown } } } | undefined)?.data;
  const meta = fromLocals ?? data?.meta;
  return { model: str(meta?.model), provider: str(meta?.provider) };
}

/**
 * `'rules'` when a grammar check got the rules-only answer because the AI failed
 * (grammar-v2.controller.ts): such a request is recorded `ok: false` with `fallback: 'rules'`, so the
 * AI's failure rate stays visible although the status is 200.
 */
function fallbackOf(body: unknown): string | null {
  return str((body as { data?: { fallback?: unknown } } | undefined)?.data?.fallback);
}

interface ResultBody {
  data?: { corrections?: unknown; engine?: unknown; meta?: { cached?: unknown; provider?: unknown } };
}

/**
 * Which engine answered: `quick` (POST /v1/grammar/quick, rules only), `rules_fallback` (the AI
 * failed and the rules answered), `languagetool` (the opt-in English hybrid answered without a
 * model) or `ai`. Null for a refused or failed request (nothing answered).
 */
export function engineOf(path: string, status: number, body: unknown, fallback: string | null): string | null {
  if (status >= 400) return null;
  if (/^\/v1\/grammar\/quick\/?$/.test(path)) return 'quick';
  if (fallback === 'rules') return 'rules_fallback';
  const data = (body as ResultBody | undefined)?.data;
  if (data?.engine === 'languagetool' || data?.meta?.provider === 'languagetool') return 'languagetool';
  return 'ai';
}

/** Fixes in a grammar answer (`corrections`); null for features without fixes or a failed request. */
export function fixCountOf(status: number, body: unknown): number | null {
  if (status >= 400) return null;
  const corrections = (body as ResultBody | undefined)?.data?.corrections;
  return Array.isArray(corrections) ? corrections.length : null;
}

/** True when the answer came from the response cache (`meta.cached`); null when the feature does not say. */
export function cacheHitOf(status: number, body: unknown): boolean | null {
  if (status >= 400) return null;
  const cached = (body as ResultBody | undefined)?.data?.meta?.cached;
  return typeof cached === 'boolean' ? cached : null;
}

/**
 * Words this request was charged (word-quota.middleware sets req.chargedWords). A failed request is
 * refunded (status >= 400, or markAiFailed), so it counts 0. Null when nothing was charged at all
 * (signed out, /quick).
 */
function wordsCharged(req: Request, res: Response): number | null {
  if (req.chargedWords === undefined) return null;
  return res.statusCode >= 400 || res.locals?.wordQuotaAiFailed === true ? 0 : req.chargedWords;
}

export function apiRequestEvents(req: Request, res: Response, next: NextFunction): void {
  const path = req.originalUrl.split('?')[0];
  if (req.method !== 'POST' || !TRACKED.test(path)) return next();

  const started = Date.now();
  requestTimings.begin(req.id, started);
  let responseBody: unknown;
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    responseBody = body;
    return json(body);
  };

  res.on('finish', () => {
    // Measured now, when the response is done: not after the user lookup below, which would add its time.
    const finishedAt = Date.now();
    // Taken even when analytics is off, so the timing note never outlives the request.
    const timings = requestTimings.take(req.id, finishedAt);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = body.text ?? body.prompt ?? body.content;
    const { model, provider } = aiMeta(res, responseBody);
    const fallback = fallbackOf(responseBody);
    const languages = {
      language: str(body.language),
      sourceLanguage: str(body.sourceLanguage ?? body.sourceLang ?? body.source),
      targetLanguage: str(body.targetLanguage ?? body.targetLang ?? body.target),
      tone: str(body.tone),
      voice: str(body.voice),
    };

    if (req.id && res.statusCode < 400) {
      requestMeta.remember(req.id, { uid: req.user?.uid ?? null, feature: feature(path), model, provider, ...languages });
    }
    if (!analytics.enabled()) return;

    void userFields(req.user?.uid).then((user) =>
      analytics.track({
        ...user,
        ...eventContextFields(req),
        event: 'api_request',
        request_id: req.id ?? null,
        props: {
          feature: feature(path),
          path,
          status: res.statusCode,
          ok: res.statusCode < 400 && fallback === null,
          fallback,
          latency_ms: finishedAt - started,
          // Where that time went (numbers only): analytics/request-timings.ts.
          quota_ms: timings?.quota_ms ?? null,
          before_ai_ms: timings?.before_ai_ms ?? null,
          ai_ms: timings?.ai_ms ?? null,
          ai_calls: timings?.ai_calls ?? null,
          after_ai_ms: timings?.after_ai_ms ?? null,
          text_chars: typeof text === 'string' ? text.length : null,
          language: languages.language,
          source_language: languages.sourceLanguage,
          target_language: languages.targetLanguage,
          tone: languages.tone,
          voice: languages.voice,
          model,
          provider,
          // Refunded when the request failed (word-quota.middleware), so 0 then.
          words_charged: wordsCharged(req, res),
          fix_count: fixCountOf(res.statusCode, responseBody),
          engine: engineOf(path, res.statusCode, responseBody, fallback),
          cache_hit: cacheHitOf(res.statusCode, responseBody),
          signed_in: Boolean(req.user?.uid),
        },
      }),
    );
  });
  next();
}
