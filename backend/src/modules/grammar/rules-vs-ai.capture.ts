/**
 * Rules vs AI on AI grammar checks (docs/analytics/ANALYTICS-PLAN.md D5, §4.1, §10 step 4).
 *
 * When an AI grammar check runs (`/v1/grammar/check`, `/v1/grammar/check-v2`, `/v1/try/grammar`), the
 * quick check's rules (quick.service.ts: the Tibetan rule engine and, while QUICK_ENGLISH_ENABLED is on (the default),
 * Harper; the same single Harper instance, never a second copy) also run on the ORIGINAL text, and
 * their fixes are compared with what the model itself changed (grammar.service ModelAnswer, before the
 * Tibetan rule repairs are applied to its answer). One row per check goes to `analytics.check_results`:
 * counts and rule ids, never text.
 *
 * Never slows or fails the answer:
 * - the rules start on the next turn of the event loop, while the model call is waiting on the network,
 *   and nothing in the response path awaits them; the comparison and the write happen after the
 *   response is sent;
 * - any error skips the comparison; a run longer than RULES_VS_AI_BUDGET_MS is dropped;
 * - at most MAX_IN_FLIGHT rule runs at once, others are skipped (load shedding).
 * Skipped too: clarity checks (the rules do not make text clearer), checks the AI did not answer
 * (failure, rules fallback, LanguageTool), and texts the rules could not read at all.
 *
 * Only the scripts the rules read are compared: with English rules off, the model's fixes outside
 * Tibetan are left out, so they are not counted as rules misses.
 *
 * `req.rulesVsAi` exposes both fix lists with spans and text for the safety layer (`safety.texts`
 * `rules_enc` / `ai_enc`, plan step 3). It holds user text: memory only, never logged here.
 */
import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { env } from '../../config/env';
import logger from '../../utils/logger';
import { analytics } from '../../analytics/analytics.service';
import { userFields } from '../../analytics/user-context';
import { compareFixes, type CapturedFix, type Comparison } from '../../analytics/rules-vs-ai';
import { TIBETAN_RULES_VERSION } from '../../utils/tibetan/rule-fixes';
import { quickService, type QuickResult } from './quick.service';
import type { ModelAnswer } from './grammar.service';

/** Both sides of one check, with spans and text. For the safety layer only (encrypted there). */
export interface RulesVsAiCapture {
  requestId: string;
  language: string;
  engineVersion: string;
  rules: CapturedFix[];
  ai: CapturedFix[];
  comparison: Comparison;
}

declare global {
  namespace Express {
    interface Request {
      /**
       * The rules-vs-AI capture of this grammar check; settles after the response is sent, null when it
       * was skipped. Holds user text: memory only.
       */
      rulesVsAi?: Promise<RulesVsAiCapture | null>;
    }
  }
}

export type CheckEndpoint = 'grammar' | 'grammar_v2' | 'try_grammar';

export interface CaptureOptions {
  endpoint: CheckEndpoint;
  mode?: string;
  /** A selection-assist check: compared on the whole text, which is what the model answered. */
  ranged?: boolean;
}

const MAX_IN_FLIGHT = 4;
let inFlight = 0;
let runRules: (text: string, requestId: string) => Promise<QuickResult> = (text, id) => quickService.check(text, id, undefined, { priority: 'low' });

const TIBETAN = /[ༀ-࿿]/;

function budgetMs(): number {
  const n = parseInt(String(env.RULES_VS_AI_BUDGET_MS ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 3000;
}

/** The rules' fixes and flags as CapturedFix (spans index the text the client sent). */
export function rulesSide(q: QuickResult): CapturedFix[] {
  const fixes: CapturedFix[] = q.result.corrections.map((c) => ({
    source: 'rules',
    kind: 'fix',
    rule_id: q.ruleIds.get(c) ?? null,
    error_type: c.error_type,
    start: c.start_index,
    end: c.end_index,
    original: c.original,
    replacement: c.replacement,
  }));
  const flags: CapturedFix[] = (q.result.possibleIssues ?? []).map((p) => ({
    source: 'rules',
    kind: 'flag',
    rule_id: p.rule_id,
    error_type: p.error_type,
    start: p.start_index,
    end: p.end_index,
    original: p.original,
    replacement: p.options[0] ?? '',
    options: p.options,
  }));
  return [...fixes, ...flags];
}

/** The model's fixes in the scripts the rules read (see the note at the top). */
export function aiSide(answer: ModelAnswer, read: QuickResult['read']): CapturedFix[] {
  return answer.corrections
    .filter((c) => (TIBETAN.test(c.original + c.replacement) ? read.tibetan : read.english))
    .map((c) => ({
      source: 'ai',
      kind: 'fix',
      rule_id: null,
      error_type: c.error_type,
      start: c.start_index,
      end: c.end_index,
      original: c.original,
      replacement: c.replacement,
    }));
}

export function engineVersion(read: QuickResult['read']): string {
  return [read.tibetan ? `bo:${TIBETAN_RULES_VERSION}` : '', read.english ? 'en:harper' : ''].filter(Boolean).join('+');
}

function timeout(ms: number): Promise<null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    t.unref?.();
  });
}

/**
 * Starts the capture for one grammar check. Returns the observer to pass to grammarService.check, or
 * undefined when this check is not compared. Sets `req.rulesVsAi`.
 */
export function beginRulesVsAi(req: Request, res: Response, text: string, opts: CaptureOptions): ((a: ModelAnswer) => void) | undefined {
  if (env.RULES_VS_AI_ENABLED !== true) return undefined;
  // Nothing would keep the result yet. The safety layer (safety.texts) widens this when it reads req.rulesVsAi.
  if (!analytics.enabled()) return undefined;
  if (opts.mode === 'clarity' || typeof text !== 'string' || !text.trim()) return undefined;
  if (inFlight >= MAX_IN_FLIGHT) return undefined;
  const requestId = req.id ?? 'unknown';

  inFlight++;
  let rulesMs = 0;
  const rules: Promise<QuickResult | null> = new Promise<QuickResult | null>((resolve) => {
    // Next turn of the event loop: the model request goes out first.
    setImmediate(() => {
      const started = Date.now();
      runRules(text, requestId)
        .then((q) => {
          rulesMs = Date.now() - started;
          resolve(q);
        })
        .catch((err: Error) => {
          logger.warn('Rules-vs-AI: rules failed, skipped', { request_id: requestId, err: err.message });
          resolve(null);
        });
    });
  }).finally(() => {
    inFlight--;
  });
  const rulesInBudget = Promise.race([rules, timeout(budgetMs())]);

  let answer: ModelAnswer | null = null;
  const answered = new Promise<ModelAnswer | null>((resolve) => {
    const done = (): void => resolve(answer);
    res.once('finish', done);
    res.once('close', done);
  });

  req.rulesVsAi = Promise.all([rulesInBudget, answered])
    .then(([q, a]): RulesVsAiCapture | null => {
      if (!q || !a || !q.checked || res.statusCode >= 400) return null;
      const rulesFixes = rulesSide(q);
      const aiFixes = aiSide(a, q.read);
      return {
        requestId,
        language: a.language,
        engineVersion: engineVersion(q.read),
        rules: rulesFixes,
        ai: aiFixes,
        comparison: compareFixes(text, rulesFixes, aiFixes),
      };
    })
    .catch((err: Error) => {
      logger.warn('Rules-vs-AI: comparison failed, skipped', { request_id: requestId, err: err.message });
      return null;
    });

  void req.rulesVsAi.then(async (capture) => {
    if (!capture || !answer || !analytics.enabled()) return;
    const a: ModelAnswer = answer;
    try {
      const user = await userFields(req.user?.uid);
      const linkable = user.consent !== false;
      const c = capture.comparison;
      analytics.trackCheckResult({
        row_id: randomUUID(),
        ts: new Date().toISOString(),
        request_id: linkable && req.id ? req.id : null,
        user_id: user.user_id ?? null,
        role: user.role ?? null,
        tier: user.tier ?? null,
        platform: null, // no platform header yet; the request context (plan step 2) adds it
        endpoint: opts.endpoint,
        language: capture.language,
        engine_version: capture.engineVersion,
        ranged: Boolean(opts.ranged),
        rules_count: c.rules_count,
        rules_fix_count: c.rules_fix_count,
        rules_flag_count: c.rules_flag_count,
        ai_count: c.ai_count,
        both_count: c.both_count,
        differ_count: c.differ_count,
        rules_only_count: c.rules_only_count,
        ai_only_count: c.ai_only_count,
        final_count: a.finalCount,
        per_rule: JSON.stringify(c.per_rule),
        latency_rules_ms: rulesMs,
        latency_ai_ms: a.latencyMs,
        ai_cached: a.cached,
        model: a.model,
        provider: a.provider,
      });
    } catch (err) {
      logger.warn('Rules-vs-AI: row not written', { request_id: requestId, err: (err as Error).message });
    }
  });

  return (a: ModelAnswer) => {
    answer = a;
  };
}

/** Test hooks. */
export function _setRulesRunnerForTests(fn: ((text: string, requestId: string) => Promise<QuickResult>) | null): void {
  runRules = fn ?? ((text, id) => quickService.check(text, id, undefined, { priority: 'low' }));
}
export function _inFlightForTests(): number {
  return inFlight;
}
