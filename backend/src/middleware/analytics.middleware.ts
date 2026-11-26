/**
 * Emits one `api_request` analytics event per call to an AI feature (grammar, tone,
 * translation, humanize, content, free try), after the response is sent.
 *
 * Records what was asked and how it went — feature, status, latency, text length,
 * language, tone/voice, model and provider, estimated tokens — never the text itself.
 *
 * Also remembers the model/provider/languages per request id for a while (requestMeta),
 * so feedback sent later about this response is stored with the model that really answered.
 */
import type { Request, Response, NextFunction } from 'express';
import { analytics } from '../analytics/analytics.service';
import { userFields } from '../analytics/user-context';
import { requestMeta } from '../analytics/request-meta';
import { eventContextFields } from '../safety/request-context';

const TRACKED = /^\/v1\/(grammar|tone|translation|humanize|content|try)(\/|$)/;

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

export function apiRequestEvents(req: Request, res: Response, next: NextFunction): void {
  const path = req.originalUrl.split('?')[0];
  if (req.method !== 'POST' || !TRACKED.test(path)) return next();

  const started = Date.now();
  let responseBody: unknown;
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    responseBody = body;
    return json(body);
  };

  res.on('finish', () => {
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
          latency_ms: Date.now() - started,
          text_chars: typeof text === 'string' ? text.length : null,
          language: languages.language,
          source_language: languages.sourceLanguage,
          target_language: languages.targetLanguage,
          tone: languages.tone,
          voice: languages.voice,
          model,
          provider,
          estimated_tokens: req.tokenReservation?.estimatedTokens ?? null,
          signed_in: Boolean(req.user?.uid),
        },
      }),
    );
  });
  next();
}
