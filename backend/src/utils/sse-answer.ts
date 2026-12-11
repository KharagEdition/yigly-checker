/**
 * Streamed answers for Rewrite (tone), Humanize and Reply, as server-sent events (backend/docs/LONG-TEXT-CHUNKING.md
 * §6). Opt-in: only when AI_STREAMING_ENABLED is on AND the client sends `Accept: text/event-stream`. Every other
 * client gets the JSON answer exactly as before.
 *
 * Events, in order:
 *   start  {}                                 headers are sent, the model is being asked
 *   delta  { index, text }                    more text of answer `index` (0 for Humanize; 0..n-1 for the versions
 *                                             of a Rewrite or Reply), to append to what was shown
 *   reset  {}                                 clear everything shown: another model starts the answer again
 *   done   { data }                           the final answer: `data` is exactly the `data` of the JSON response.
 *                                             Show this, not the deltas (it is cleaned and checked)
 *   error  { code, message }                  the request failed. The words are refunded (markAiFailed) unless a
 *                                             model's whole answer was shown (streamed with text): that is charged even if its final
 *                                             check refused it (or a reply made to fail the check would be read for
 *                                             free). A client that hangs up is charged, as for JSON requests
 *                                             (word-quota's close handler settles first).
 *
 * The safety store and analytics learn the outcome from res.locals (there is no res.json): `safetyOutput` and
 * `aiMeta` on done, the AI error code on error.
 */

import type { Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';
import { markAiFailed } from '../middleware/word-quota.middleware';
import { requestTimings } from '../analytics/request-timings';
import { AI_ERROR_CODE_LOCAL } from '../middleware/server-events.middleware';
import { customerMessage } from './ai.error';
import logger from './logger';

/** The client asked for a stream and streaming is on. */
export function wantsStream(req: Request): boolean {
  if (!env.AI_STREAMING_ENABLED) return false;
  const accept = req.headers?.accept;
  return typeof accept === 'string' && accept.toLowerCase().includes('text/event-stream');
}

export interface AnswerStream {
  delta(index: number, text: string): void;
  reset(): void;
  /** A whole answer has been streamed to the client (whether or not its final check then passes). */
  complete(): void;
  /** Aborted when the client closes the connection. */
  signal: AbortSignal;
}

function send(res: Response, event: string, data: object): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * Answer `req` as a stream: `run` gets the stream to write deltas to and returns the final `data`. Errors become an
 * `error` event (the status is already 200, so the words are refunded with markAiFailed, as /v1/content does).
 */
export async function answerAsStream(req: Request, res: Response, run: (out: AnswerStream) => Promise<unknown>): Promise<void> {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.status(200);
  res.flushHeaders();
  requestTimings.streamed(req.id);

  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) abort.abort();
  });
  send(res, 'start', {});
  // Set when a model's whole answer reached the client; a half answer cut off by a failing model is not, nor a
  // "whole answer" of which the client saw no text (a model that wrote prose where Reply expects JSON versions).
  let answerShown = false;
  let textSinceReset = false;
  try {
    const data = await run({
      delta: (index, text) => {
        if (!text) return;
        textSinceReset = true;
        send(res, 'delta', { index, text });
      },
      reset: () => {
        textSinceReset = false;
        send(res, 'reset', {});
      },
      complete: () => {
        if (textSinceReset) answerShown = true;
      },
      signal: abort.signal,
    });
    // What the JSON path's res.json would have shown the safety store and analytics.
    res.locals.safetyOutput = JSON.stringify(data ?? null);
    const meta = (data as { meta?: unknown } | null | undefined)?.meta;
    if (meta && typeof meta === 'object') res.locals.aiMeta = meta;
    send(res, 'done', { data });
  } catch (err) {
    // AppError messages are written for users; anything else may carry internal detail.
    const code = err instanceof AppError ? err.code : 'AI_PROVIDER_ERROR';
    const message = err instanceof AppError ? err.message : customerMessage('AI_PROVIDER_ERROR');
    logger.warn('Streamed answer failed', { request_id: req.id, code });
    // A hang-up is not an AI failure (and is charged by word-quota's close handler, as for JSON).
    if (!abort.signal.aborted) res.locals[AI_ERROR_CODE_LOCAL] = code;
    // A whole answer the client has read is charged even when its final check refused it: otherwise a reply made
    // to fail the check (too long, a bad item) would be read in full and refunded. A half answer cut off by a
    // failing model, with no whole answer after it, is refunded as on the JSON path.
    if (!answerShown) markAiFailed(res);
    send(res, 'error', { code, message });
  } finally {
    res.end();
  }
}

/**
 * The strings of the `"variations"` array in a JSON answer that is still being written: complete ones, and the
 * one being written so far (escapes decoded; a half-written escape at the end is left out until it is complete).
 */
export function partialVariations(raw: string): string[] {
  const key = raw.indexOf('"variations"');
  if (key < 0) return [];
  let i = raw.indexOf('[', key);
  if (i < 0) return [];
  i++;
  const out: string[] = [];
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === ']') break;
    if (ch !== '"') { i++; continue; }
    // A string: decode until the closing quote or the end of what has arrived.
    let s = '';
    i++;
    let closed = false;
    while (i < raw.length) {
      const c = raw[i];
      if (c === '"') { closed = true; i++; break; }
      if (c === '\\') {
        const e = raw[i + 1];
        if (e === undefined) { i = raw.length; break; }
        if (e === 'u') {
          const hex = raw.slice(i + 2, i + 6);
          if (hex.length < 4) { i = raw.length; break; }
          s += String.fromCharCode(parseInt(hex, 16));
          i += 6;
          continue;
        }
        s += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' } as Record<string, string>)[e] ?? e;
        i += 2;
        continue;
      }
      s += c;
      i++;
    }
    out.push(s);
    if (!closed) break;
  }
  return out;
}

/**
 * Turns the raw text of a `{"variations": [...]}` answer, arriving piece by piece, into deltas per version.
 * `reset()` starts over (another model writes the answer again).
 */
export class VariationDeltas {
  private raw = '';
  private sent: number[] = [];

  constructor(private readonly emit: (index: number, text: string) => void) {}

  push(text: string): void {
    this.raw += text;
    partialVariations(this.raw).forEach((v, index) => {
      const already = this.sent[index] ?? 0;
      if (v.length > already) {
        this.emit(index, v.slice(already));
        this.sent[index] = v.length;
      }
    });
  }

  reset(): void {
    this.raw = '';
    this.sent = [];
  }
}
