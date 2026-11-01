/**
 * Emits one `api_request` analytics event per call to an AI feature (grammar, tone,
 * translation, humanize, content, free try), after the response is sent.
 *
 * Records what was asked and how it went — feature, status, latency, text length,
 * language, tone/voice, estimated tokens — never the text itself.
 */
import type { Request, Response, NextFunction } from 'express';
import { analytics } from '../analytics/analytics.service';
import { userFields } from '../analytics/user-context';

const TRACKED = /^\/v1\/(grammar|tone|translation|humanize|content|try)(\/|$)/;

function feature(path: string): string {
  // "/v1/try/grammar" -> "try_grammar", "/v1/grammar/check" -> "grammar"
  const parts = path.split('/').filter(Boolean); // ["v1", "try", "grammar"]
  return parts[1] === 'try' && parts[2] ? `try_${parts[2]}` : parts[1];
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length <= 40 ? v : null;
}

export function apiRequestEvents(req: Request, res: Response, next: NextFunction): void {
  const path = req.originalUrl.split('?')[0];
  if (req.method !== 'POST' || !TRACKED.test(path) || !analytics.enabled()) return next();

  const started = Date.now();
  res.on('finish', () => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = body.text ?? body.prompt ?? body.content;
    void userFields(req.user?.uid).then((user) =>
      analytics.track({
        ...user,
        event: 'api_request',
        request_id: req.id ?? null,
        props: {
          feature: feature(path),
          path,
          status: res.statusCode,
          ok: res.statusCode < 400,
          latency_ms: Date.now() - started,
          text_chars: typeof text === 'string' ? text.length : null,
          language: str(body.language),
          source_language: str(body.sourceLanguage ?? body.source),
          target_language: str(body.targetLanguage ?? body.target),
          tone: str(body.tone),
          voice: str(body.voice),
          estimated_tokens: req.tokenReservation?.estimatedTokens ?? null,
          signed_in: Boolean(req.user?.uid),
        },
      }),
    );
  });
  next();
}
