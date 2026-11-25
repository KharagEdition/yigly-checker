import { Router } from 'express';
import { grammarController } from './grammar.controller';
import { grammarV2Controller } from './grammar-v2.controller';
import { validate } from '../../middleware/validate.middleware';
import { authMiddleware } from '../../middleware/auth.middleware';
import { blocklistMiddleware } from '../../middleware/blocklist.middleware';
import { userRateLimiter } from '../../middleware/rateLimit.middleware';
import { wordQuota } from '../../middleware/word-quota.middleware';
import { requirePaidTierWhen } from '../../middleware/tier.middleware';
import { grammarCheckSchema, grammarCheckV2Schema } from './grammar.schema';

const router = Router();

/**
 * A body that has a `selection` field at all, whatever its value, is a ranged check (selection
 * assist, Premium: docs/engineering/SELECTION-ASSIST.md). Checked on the raw body before
 * validation, so a malformed range gets 403 for a non-Premium user, never a free ranged check.
 * The only way to a ranged answer is a `selection` that passes the schema, and such a body has
 * passed this gate.
 */
export function hasSelectionField(req: { body?: unknown }): boolean {
  return typeof req.body === 'object' && req.body !== null && 'selection' in req.body;
}

router.post(
  '/check',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  wordQuota('grammar'),
  grammarController.check,
);

// v2 "analyze" endpoint: same request contract and corrections as /check, plus engine, summary and
// groups. STABLE: every client (web, Android, iOS, Desktop, Extension) uses it, so its response is
// a public contract; change it only in a backwards-compatible way (audit 2026-11-17, API-6).
// Without `selection` it is open to every plan and answers exactly as before.
router.post(
  '/check-v2',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  requirePaidTierWhen(hasSelectionField, 'Selection assist'),
  validate(grammarCheckV2Schema),
  wordQuota('grammar'),
  grammarV2Controller.analyze,
);

// Quick check: grammar rules only (Harper for English, the Tibetan rules for Tibetan), no model and no
// words charged, for clients that cannot run the rules on the device and for the instant layer.
// Signed in and rate-limited like every check; the text is checked in memory and never stored or logged.
router.post(
  '/quick',
  authMiddleware,
  blocklistMiddleware,
  userRateLimiter,
  validate(grammarCheckSchema),
  grammarV2Controller.quick,
);

export default router;
