/**
 * POST /v1/device-ai/results — a text a signed-in client checked with an AI model on the device (the
 * web editor's English check with Chrome's built-in Gemini Nano), with the model's answer. The device
 * check costs us nothing, so this is how its requests and answers reach the same store as the server's
 * AI checks: analytics for everyone, training only with consent (docs/engineering/DEVICE-AI-RESULTS.md).
 *
 * Storage follows the safety layer, as the rules results do (rules-results.router.ts): each item becomes
 * a `safety.texts` row with feature 'device_ai', encrypted in memory before anything is queued
 * (safety/text-crypto, AES-256-GCM): `input_enc` = the text, `output_enc` = the model's answer.
 * `research_ok` marks training/research use (adult with research consent at the time); under-18 rows
 * are never research. Rows go through `safety.hold` per source (account + platform + field), so a draft
 * checked more than once ("i", "i wnat", …) is still one row. The `safety.requests` row of the call
 * (safety.middleware, SAFETY_TRACKED) names the model with provider 'device' and charges no words.
 *
 * Off (SAFETY_SINK unset or SAFETY_TEXT_KEY missing): answers 202 with `stored: false` and keeps
 * nothing. The text is never logged; errors log the reason only. No words are charged.
 */
import { randomUUID } from 'crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { validate } from '../../middleware/validate.middleware';
import { dailyCaps, maxBodyBytes } from '../../middleware/write-caps.middleware';
import { tooLongForPlan } from '../../middleware/word-quota.middleware';
import { accessService } from '../../services/access.service';
import { SharedCounterStore, sharedCounter } from '../../utils/shared-counter';
import { AppError } from '../../middleware/error.middleware';
import { safety, type SafetyTextRow } from '../../safety/safety.service';
import { textCrypto } from '../../safety/text-crypto';
import { safetyUserSnapshot } from '../../safety/user-snapshot';
import logger from '../../utils/logger';
import { DEVICE_AI_LIMITS, deviceAiResultsSchema, type DeviceAiBatch, type DeviceAiItem } from './device-ai.schema';

const router = Router();

/** `safety.texts.feature` of these rows. */
export const DEVICE_AI_FEATURE = 'device_ai';
/** `safety.requests.provider` of these calls: the model ran on the user's device. */
export const DEVICE_PROVIDER = 'device';

/**
 * Clients send a batch after each on-device check (a 5 s typing pause at most) or when they come back
 * online with a queue, so a person sends a few a minute.
 */
export const DEVICE_AI_PER_MINUTE = 30;
export const DEVICE_AI_PER_DAY = 3_000;
/** Texts per account per day (a request carries up to 20): bounds what one account puts in the store. */
export const DEVICE_AI_ITEMS_PER_DAY = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const perMinute = rateLimit({
  windowMs: 60_000,
  store: new SharedCounterStore('device-ai'),
  limit: DEVICE_AI_PER_MINUTE,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user?.uid ?? req.ip ?? 'unknown',
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many device AI results.' } },
});

const perDay = dailyCaps({
  name: 'device-ai',
  perIp: DEVICE_AI_PER_DAY,
  perUser: DEVICE_AI_PER_DAY,
  global: 2_000_000,
  code: 'RATE_LIMITED',
  message: 'Too many device AI results today.',
});

async function itemsDailyCap(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const key = `device-ai:items:${req.user!.uid}:${new Date().toISOString().slice(0, 10)}`;
    const n = (req.body as DeviceAiBatch).items.length;
    let count = 0;
    for (let i = 0; i < n; i++) count = (await sharedCounter.increment(key, DAY_MS)).count;
    if (count > DEVICE_AI_ITEMS_PER_DAY) return next(new AppError('RATE_LIMITED', 'Too many device AI results today.', 429));
    next();
  } catch (err) {
    next(err);
  }
}

/** The plan's characters-per-request limit on every item, as for a server check. Fails open. */
async function planCharLimitEach(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const uid = req.user!.uid;
  let tooLong: Error | null = null;
  try {
    const access = await accessService.getAccess(uid);
    for (const item of (req.body as DeviceAiBatch).items) {
      tooLong = tooLongForPlan(access.plan, access.words, item.text);
      if (tooLong) break;
    }
  } catch (err) {
    logger.error('Failed to read the plan for the character limit, allowing device AI results', { request_id: req.id, uid, err: (err as Error).message });
  }
  next(tooLong ?? undefined);
}

/** A check queued offline for longer than DEVICE_AI_LIMITS.maxAgeMs (or dated ahead) is refused. */
function fresh(item: DeviceAiItem, now: number): boolean {
  const at = Date.parse(item.checkedAt);
  return at <= now + 5 * 60_000 && now - at <= DEVICE_AI_LIMITS.maxAgeMs;
}

/** What is stored in `output_enc`: the model's answer and how it was got (no user text but its fixes). */
export function deviceAnswer(batch: Pick<DeviceAiBatch, 'platform' | 'appVersion'>, item: DeviceAiItem) {
  return {
    // Reported by the user's browser, not produced by a model we ran: never trusted as model output.
    source: 'client',
    model: item.model,
    engine: item.engine,
    prompt_version: item.promptVersion ?? null,
    platform: batch.platform,
    app_version: batch.appVersion ?? null,
    trigger: item.trigger,
    latency_ms: item.latencyMs,
    checked_at: item.checkedAt,
    fixed_text: item.fixedText,
    corrections: item.corrections.map((c) => ({ start: c.start, end: c.end, original: c.original, replacement: c.replacement, error_type: c.errorType })),
  };
}

router.post(
  '/results',
  maxBodyBytes(DEVICE_AI_LIMITS.maxBodyBytes),
  authMiddleware,
  blocklistMiddleware,
  perMinute,
  validate(deviceAiResultsSchema),
  perDay,
  itemsDailyCap,
  planCharLimitEach,
  async (req, res, next) => {
    try {
      const batch = req.body as DeviceAiBatch;
      const uid = req.user!.uid;
      const now = Date.now();
      const items = batch.items.filter((i) => fresh(i, now));
      // The calls row (safety.middleware) names the model; provider 'device', no words charged.
      res.locals.aiMeta = { model: items[0]?.model ?? batch.items[0]!.model, provider: DEVICE_PROVIDER };
      const version = textCrypto.keyVersion();
      const stored = safety.enabled() && version !== null && items.length > 0;
      if (stored) {
        const snap = await safetyUserSnapshot(uid);
        const ts = new Date(now).toISOString();
        // Texts of one request are different texts: never coalesced with each other.
        const batchTag = randomUUID();
        for (const item of items) {
          const requestId = randomUUID();
          const row: SafetyTextRow = {
            request_id: requestId,
            ts,
            uid,
            feature: DEVICE_AI_FEATURE,
            language: item.language,
            input_enc: textCrypto.encrypt(JSON.stringify({ text: item.text, language: item.language }), requestId, 'input_enc'),
            output_enc: textCrypto.encrypt(JSON.stringify(deviceAnswer(batch, item)), requestId, 'output_enc'),
            rules_enc: null,
            ai_enc: null,
            key_version: version,
            research_ok: snap.research_ok,
            under_18: snap.under_18,
          };
          safety.hold('texts', `device_ai|u:${uid}|${batch.platform}|${item.fieldId ?? '-'}`, item.text, row, { batch: batchTag });
        }
      }
      res.status(202).json({ success: true, data: { accepted: items.length, dropped: batch.items.length - items.length, stored } });
    } catch (err) {
      // The reason only: never the text.
      logger.error('Device AI results failed', { request_id: req.id, err: (err as Error).message });
      next(err);
    }
  },
);

export default router;
