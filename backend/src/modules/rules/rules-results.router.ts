/**
 * POST /v1/rules/results — the FINAL text a signed-in client checked with the rules on the device,
 * with the rule results, stored encrypted next to the AI results so rules and AI can be compared
 * (owner decision 2026-12-02; docs/analytics/ANALYTICS-PLAN.md §4.2, D2/D4). Contract and client
 * logic: shared/basic-check/rules-upload.ts.
 *
 * Storage follows the safety layer: for everyone (D2/D4), `research_ok` marks research use (adult
 * with research consent at the time), under-18 rows are never research. Each item becomes, in
 * memory and encrypted before anything is queued (safety/text-crypto, AES-256-GCM):
 * - `rules_enc` of the same account's AI grammar check of a text containing this paragraph, when that
 *   check's row is still waiting in the safety layer (joined, no separate row); else
 * - a `safety.texts` row of its own with feature 'rules' (input_enc = the text, rules_enc = results).
 * Rows go through `safety.hold` per source (account + platform + field), so a draft sent more than
 * once ("i", "i wnat", …) is still one row.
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
import { RULES_FEATURE, safety, type SafetyTextRow } from '../../safety/safety.service';
import { textCrypto } from '../../safety/text-crypto';
import { safetyUserSnapshot } from '../../safety/user-snapshot';
import logger from '../../utils/logger';
import { RULES_RESULTS_LIMITS, rulesResultsSchema, type RulesResultsBatch, type RulesResultItem } from './rules-results.schema';

const router = Router();

/**
 * Clients send only settled text (after 12 s idle, on blur, on an AI check, on accept or close), so
 * a person sends a few batches a minute at most.
 */
export const RULES_RESULTS_PER_MINUTE = 30;
export const RULES_RESULTS_PER_DAY = 3_000;

const rulesResultsLimiter = rateLimit({
  windowMs: 60_000,
  store: new SharedCounterStore('rules-results'),
  limit: RULES_RESULTS_PER_MINUTE,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.user?.uid ?? req.ip ?? 'unknown',
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many rules results.' } },
});

const rulesResultsDailyCaps = dailyCaps({
  name: 'rules-results',
  perIp: RULES_RESULTS_PER_DAY,
  perUser: RULES_RESULTS_PER_DAY,
  global: 2_000_000,
  code: 'RATE_LIMITED',
  message: 'Too many rules results today.',
});

/**
 * Texts per account per day (each request may carry up to 20): bounds what one free account can
 * put into the safety store (cost, and memory of the hold shared with other users).
 */
export const RULES_RESULTS_ITEMS_PER_DAY = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

async function itemsDailyCap(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const uid = req.user!.uid;
    const day = new Date().toISOString().slice(0, 10);
    const key = `rules-results:items:${uid}:${day}`;
    const n = (req.body as RulesResultsBatch).items.length;
    let count = 0;
    for (let i = 0; i < n; i++) count = (await sharedCounter.increment(key, DAY_MS)).count;
    if (count > RULES_RESULTS_ITEMS_PER_DAY) return next(new AppError('RATE_LIMITED', 'Too many rules results today.', 429));
    next();
  } catch (err) {
    next(err);
  }
}

/** The plan's characters-per-request limit on every item (as the quick check, planCharLimit). Fails open. */
async function planCharLimitEach(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) return next();
  let tooLong: Error | null = null;
  try {
    const access = await accessService.getAccess(uid);
    for (const item of (req.body as RulesResultsBatch).items) {
      tooLong = tooLongForPlan(access.plan, access.words, item.text);
      if (tooLong) break;
    }
  } catch (err) {
    logger.error('Failed to read the plan for the character limit, allowing rules results', { request_id: req.id, uid, err: (err as Error).message });
  }
  next(tooLong ?? undefined);
}

/** What is stored in `rules_enc`: `{ device: [this] }` (safety.service DeviceRules). */
export function deviceRules(batch: Pick<RulesResultsBatch, 'platform' | 'appVersion'>, item: RulesResultItem) {
  return {
    offset: 0,
    text_chars: item.text.length,
    platform: batch.platform,
    app_version: batch.appVersion ?? null,
    language: item.language,
    engine: item.engine,
    engine_version: item.engineVersion ?? null,
    trigger: item.trigger,
    fixes: item.fixes.map((f) => ({
      start: f.start,
      end: f.end,
      original: f.original,
      replacement: f.replacement,
      rule_id: f.ruleId,
      error_type: f.errorType,
      kind: f.kind,
      ...(f.options ? { options: f.options } : {}),
    })),
  };
}

router.post(
  '/results',
  maxBodyBytes(RULES_RESULTS_LIMITS.maxBodyBytes),
  authMiddleware,
  blocklistMiddleware,
  rulesResultsLimiter,
  validate(rulesResultsSchema),
  rulesResultsDailyCaps,
  itemsDailyCap,
  planCharLimitEach,
  async (req, res, next) => {
    try {
      const batch = req.body as RulesResultsBatch;
      const uid = req.user!.uid;
      const version = textCrypto.keyVersion();
      const stored = safety.enabled() && version !== null;
      if (stored) {
        const snap = await safetyUserSnapshot(uid);
        const ts = new Date().toISOString();
        // Paragraphs of one request are different texts: never coalesced with each other.
        const batchTag = randomUUID();
        for (const item of batch.items) {
          const requestId = randomUUID();
          const row: SafetyTextRow = {
            request_id: requestId,
            ts,
            uid,
            feature: RULES_FEATURE,
            language: item.language,
            input_enc: textCrypto.encrypt(JSON.stringify({ text: item.text, language: item.language }), requestId, 'input_enc'),
            output_enc: null,
            rules_enc: textCrypto.encrypt(JSON.stringify({ device: [deviceRules(batch, item)] }), requestId, 'rules_enc'),
            ai_enc: null,
            key_version: version,
            research_ok: snap.research_ok,
            under_18: snap.under_18,
          };
          safety.hold('texts', `rules|u:${uid}|${batch.platform}|${item.fieldId ?? '-'}`, item.text, row, { batch: batchTag });
        }
      }
      res.status(202).json({ success: true, data: { accepted: batch.items.length, stored } });
    } catch (err) {
      // The reason only: never the text.
      logger.error('Rules results failed', { request_id: req.id, err: (err as Error).message });
      next(err);
    }
  },
);

export default router;
