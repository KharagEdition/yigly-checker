/**
 * Admin routes — protected by X-Admin-Key header (see adminMiddleware).
 *
 * Manage app configuration, AI usage, and users:
 *   GET    /admin/config                          — current app configuration
 *   PATCH  /admin/config                          — update app configuration
 *   POST   /admin/config/reset                    — reset to defaults
 *   GET    /admin/ai-usage                        — all providers' live usage + budget
 *   PATCH  /admin/ai-usage/:provider/budget       — update budget limit
 *   GET    /admin/users/:uid/quota                — get user's token quota status
 *   PATCH  /admin/users/:uid/tier                 — update user tier
 *   GET    /admin/token-usage                     — aggregate token usage stats
 *   POST   /admin/users/:uid/block                — suspend a user account
 *   DELETE /admin/users/:uid/block                — reinstate a suspended account
 *
 * Roles, groups and limits (see docs/architecture/DATA-MODEL.md):
 *   GET    /admin/users?email=                    — find a user by email (with access + profile)
 *   GET    /admin/users/:uid                      — user, profile and effective access
 *   PATCH  /admin/users/:uid                      — set role and/or group
 *   PUT    /admin/users/:uid/limits               — per-user limit override
 *   DELETE /admin/users/:uid/limits               — remove the override
 *   GET|POST /admin/groups                        — list / create groups
 *   GET|PATCH|DELETE /admin/groups/:id            — read / change / delete a group
 *   GET    /admin/groups/:id/members              — list members
 *   POST   /admin/groups/:id/members              — add members by uid or email
 *   DELETE /admin/groups/:id/members/:uid         — remove a member
 *   GET    /admin/audit                           — recent admin actions
 *   POST   /admin/analytics/selftest              — write one test event to BigQuery and report
 *
 * Feedback review (see src/domain/feedback.ts):
 *   GET    /admin/feedback?rating=&feature=&status=&uid=&limit=  — newest feedback, with text and model
 *   GET    /admin/feedback/:id                    — one feedback record
 *   PATCH  /admin/feedback/:id                    — set review status (new|reviewed|fixed|wont_fix) and a note
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { adminMiddleware } from '../../middleware/admin.middleware';
import { SharedCounterStore } from '../../utils/shared-counter';
import { blocklistRepository } from '../../repositories/blocklist.repository';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { configRepository } from '../../repositories/config.repository';
import { tokenQuotaRepository } from '../../repositories/token-quota.repository';
import type { StoredTier } from '../../domain/plans';
import { AppError } from '../../middleware/error.middleware';
import type { ConfigUpdate } from '../../config/schema';
import type { LimitSet, UserRole } from '../../domain/access';
import logger from '../../utils/logger';
import { validate } from '../../middleware/validate.middleware';
import { groupRepository } from '../../repositories/group.repository';
import { limitOverrideRepository } from '../../repositories/limit-override.repository';
import { profileRepository } from '../../repositories/profile.repository';
import { userRepository } from '../../repositories/user.repository';
import { auditRepository } from '../../repositories/audit.repository';
import { accessService } from '../../services/access.service';
import { analytics } from '../../analytics/analytics.service';
import { feedbackRepository, type FeedbackFilter } from '../../repositories/feedback.repository';
import { FEEDBACK_FEATURES, FEEDBACK_RATINGS, FEEDBACK_STATUSES } from '../../domain/feedback';
import { feedbackReviewSchema } from '../feedback/feedback.schema';
import {
  addMembersSchema,
  configUpdateSchema,
  createGroupSchema,
  setTierSchema,
  setLimitOverrideSchema,
  updateGroupSchema,
  updateUserAccessSchema,
} from './admin.schema';

/** Admin routes authenticate with a shared secret, so there is no individual actor yet. */
const ACTOR = 'admin-key';

const router = Router();

/**
 * /admin is mounted outside the /v1 limiter. Only failed requests count (wrong key, bad input),
 * so scripts with the right key are not slowed down while key guessing is capped per IP.
 * Counted in Redis when it is connected, so a restart or deploy doesn't reset the count
 * (utils/shared-counter.ts; security audit 2026-11-04, BE-25 variant).
 */
export const ADMIN_FAILED_REQUESTS_PER_MINUTE = 20;

router.use(
  rateLimit({
    windowMs: 60_000,
    max: ADMIN_FAILED_REQUESTS_PER_MINUTE,
    store: new SharedCounterStore('admin'),
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many failed admin requests. Try again in a minute.',
        statusCode: 429,
      },
    },
  }),
);
router.use(adminMiddleware);

// ─── GET /admin/config ─────────────────────────────────────────────────────────

router.get('/config', async (_req, res, next) => {
  try {
    const config = await configRepository.get();
    res.status(200).json({ success: true, data: { config } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/config ────────────────────────────────────────────────────────

router.patch('/config', validate(configUpdateSchema), async (req, res, next) => {
  try {
    const updates = req.body as ConfigUpdate;

    if (!updates || Object.keys(updates).length === 0) {
      return next(new AppError(
        'VALIDATION_ERROR',
        'At least one config field is required.',
        400
      ));
    }

    const config = await configRepository.update(updates, 'admin');
    logger.info('Admin updated app config', { changes: Object.keys(updates) });
    res.status(200).json({ success: true, data: { config } });
  } catch (err) {
    next(err);
  }
});

// ─── POST /admin/config/reset ─────────────────────────────────────────────────────

router.post('/config/reset', async (_req, res, next) => {
  try {
    const config = await configRepository.reset('admin');
    logger.info('Admin reset app config to defaults');
    res.status(200).json({ success: true, data: { config } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /admin/ai-usage ─────────────────────────────────────────────────────────

router.get('/ai-usage', async (_req, res, next) => {
  try {
    const providers = await aiUsageRepository.getAllUsage();
    res.status(200).json({ success: true, data: { providers } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/ai-usage/:provider/budget ──────────────────────────────────────

router.patch('/ai-usage/:provider/budget', async (req, res, next) => {
  try {
    const { provider } = req.params;
    const { budgetLimitUsd } = req.body;

    if (typeof budgetLimitUsd !== 'number' || budgetLimitUsd <= 0) {
      return next(new AppError(
        'VALIDATION_ERROR',
        'budgetLimitUsd must be a positive number.',
        400
      ));
    }

    await aiUsageRepository.updateBudgetLimit(provider, budgetLimitUsd);

    logger.info('Admin updated AI budget', { provider, budgetLimitUsd });
    res.status(200).json({ success: true, data: { provider, budgetLimitUsd } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /admin/users/:uid/quota ─────────────────────────────────────────────────

/**
 * Get a user's token quota status.
 */
router.get('/users/:uid/quota', async (req, res, next) => {
  try {
    const { uid } = req.params;
    const quota = await tokenQuotaRepository.getStatus(uid);
    res.status(200).json({ success: true, data: { quota } });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH /admin/users/:uid/tier ─────────────────────────────────────────────────

/**
 * Update a user's tier.
 * Body: { tier: 'free' | 'starter' | 'premium' ('paid' = premium), expiresAt?: ISO string }
 */
router.patch('/users/:uid/tier', validate(setTierSchema), async (req, res, next) => {
  try {
    const { uid } = req.params as { uid: string };
    const { tier, expiresAt } = req.body as { tier: StoredTier; expiresAt?: string };

    const before = (await userRepository.getById(uid))?.tier ?? null;
    await tokenQuotaRepository.setUserTier(uid, tier, expiresAt);
    await auditRepository.record({
      actor: ACTOR,
      action: 'user.tier.set',
      targetType: 'user',
      targetId: uid,
      before: { tier: before },
      after: { tier, expiresAt: expiresAt ?? null },
    });

    logger.info('Admin updated user tier', { uid, tier, expiresAt });
    res.status(200).json({ success: true, data: { uid, tier, expiresAt } });
  } catch (err) {
    next(err);
  }
});

// ─── GET /admin/token-usage ──────────────────────────────────────────────────────

/**
 * Get aggregate token usage statistics across all users.
 */
router.get('/token-usage', async (_req, res, next) => {
  try {
    const stats = await tokenQuotaRepository.getAggregateStats();
    res.status(200).json({ success: true, data: { stats } });
  } catch (err) {
    next(err);
  }
});

// ─── POST /admin/users/:uid/block ─────────────────────────────────────────────────

router.post('/users/:uid/block', async (req, res, next) => {
  try {
    const { uid } = req.params;
    const { reason } = req.body as { reason?: string };

    await blocklistRepository.blockUser(uid, reason);
    await auditRepository.record({ actor: ACTOR, action: 'user.block', targetType: 'user', targetId: uid, reason });
    res.status(200).json({ success: true, data: { uid, blocked: true } });
  } catch (err) {
    next(err);
  }
});

// ─── DELETE /admin/users/:uid/block ──────────────────────────────────────────────

router.delete('/users/:uid/block', async (req, res, next) => {
  try {
    const { uid } = req.params;
    await blocklistRepository.unblockUser(uid);
    await auditRepository.record({ actor: ACTOR, action: 'user.unblock', targetType: 'user', targetId: uid });
    res.status(200).json({ success: true, data: { uid, blocked: false } });
  } catch (err) {
    next(err);
  }
});

// ─── Users: lookup, role, group, limits ─────────────────────────────────────────

async function describeUser(uid: string) {
  const [user, profile, access, override] = await Promise.all([
    userRepository.getById(uid),
    profileRepository.get(uid),
    accessService.getAccess(uid),
    limitOverrideRepository.get(uid),
  ]);
  return { user, profile, access, override };
}

router.get('/users', async (req, res, next) => {
  try {
    const email = typeof req.query.email === 'string' ? req.query.email : '';
    if (!email) return next(new AppError('VALIDATION_ERROR', 'Query parameter "email" is required.', 400));
    const found = await userRepository.getByEmail(email);
    if (!found) return next(new AppError('NOT_FOUND', 'No user with that email.', 404));
    res.status(200).json({ success: true, data: await describeUser(found.uid) });
  } catch (err) {
    next(err);
  }
});

router.get('/users/:uid', async (req, res, next) => {
  try {
    const data = await describeUser((req.params as { uid: string }).uid);
    if (!data.user) return next(new AppError('NOT_FOUND', 'User not found.', 404));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:uid', validate(updateUserAccessSchema), async (req, res, next) => {
  try {
    const { uid } = req.params as { uid: string };
    const { role, groupId, reason } = req.body as {
      role?: UserRole;
      groupId?: string | null;
      reason?: string;
    };

    const existing = await userRepository.getById(uid);
    if (!existing) return next(new AppError('NOT_FOUND', 'User not found.', 404));
    if (groupId && !(await groupRepository.get(groupId))) {
      return next(new AppError('NOT_FOUND', `Group "${groupId}" not found.`, 404));
    }

    await userRepository.setAccess(uid, { role, groupId });
    accessService.invalidate(uid);
    await auditRepository.record({
      actor: ACTOR,
      action: 'user.access.set',
      targetType: 'user',
      targetId: uid,
      reason,
      before: { role: existing.role ?? 'user', groupId: existing.groupId ?? null },
      after: {
        role: role ?? existing.role ?? 'user',
        groupId: groupId === undefined ? (existing.groupId ?? null) : groupId,
      },
    });
    res.status(200).json({ success: true, data: await describeUser(uid) });
  } catch (err) {
    next(err);
  }
});

router.put('/users/:uid/limits', validate(setLimitOverrideSchema), async (req, res, next) => {
  try {
    const { uid } = req.params as { uid: string };
    if (!(await userRepository.getById(uid))) return next(new AppError('NOT_FOUND', 'User not found.', 404));
    const { limits, reason, expiresAt } = req.body as { limits: LimitSet; reason: string; expiresAt?: string };
    const before = await limitOverrideRepository.get(uid);
    const override = await limitOverrideRepository.set({ userId: uid, limits, reason, setBy: ACTOR, expiresAt });
    accessService.invalidate(uid);
    await auditRepository.record({
      actor: ACTOR,
      action: 'user.limits.set',
      targetType: 'limits',
      targetId: uid,
      reason,
      before: before?.limits ?? null,
      after: limits,
    });
    res.status(200).json({ success: true, data: { override } });
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:uid/limits', async (req, res, next) => {
  try {
    const { uid } = req.params as { uid: string };
    const before = await limitOverrideRepository.get(uid);
    await limitOverrideRepository.delete(uid);
    accessService.invalidate(uid);
    await auditRepository.record({
      actor: ACTOR,
      action: 'user.limits.clear',
      targetType: 'limits',
      targetId: uid,
      before: before?.limits ?? null,
    });
    res.status(200).json({ success: true, data: { uid, override: null } });
  } catch (err) {
    next(err);
  }
});

// ─── Groups ──────────────────────────────────────────────────────────────────────

router.get('/groups', async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: { groups: await groupRepository.list() } });
  } catch (err) {
    next(err);
  }
});

router.post('/groups', validate(createGroupSchema), async (req, res, next) => {
  try {
    const group = await groupRepository.create({ ...req.body, createdBy: ACTOR });
    await auditRepository.record({
      actor: ACTOR,
      action: 'group.create',
      targetType: 'group',
      targetId: group.id,
      after: group,
    });
    res.status(201).json({ success: true, data: { group } });
  } catch (err) {
    next(err);
  }
});

router.get('/groups/:id', async (req, res, next) => {
  try {
    const group = await groupRepository.get((req.params as { id: string }).id);
    if (!group) return next(new AppError('NOT_FOUND', 'Group not found.', 404));
    res.status(200).json({ success: true, data: { group } });
  } catch (err) {
    next(err);
  }
});

router.patch('/groups/:id', validate(updateGroupSchema), async (req, res, next) => {
  try {
    const before = await groupRepository.get((req.params as { id: string }).id);
    const group = await groupRepository.update((req.params as { id: string }).id, req.body);
    accessService.invalidateAll();
    await auditRepository.record({
      actor: ACTOR,
      action: 'group.update',
      targetType: 'group',
      targetId: group.id,
      before,
      after: group,
    });
    res.status(200).json({ success: true, data: { group } });
  } catch (err) {
    next(err);
  }
});

router.delete('/groups/:id', async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    const before = await groupRepository.get(id);
    if (!before) return next(new AppError('NOT_FOUND', 'Group not found.', 404));
    if ((await groupRepository.countMembers(id)) > 0) {
      return next(new AppError('CONFLICT', 'Group still has members. Remove them first.', 409));
    }
    await groupRepository.delete(id);
    await auditRepository.record({ actor: ACTOR, action: 'group.delete', targetType: 'group', targetId: id, before });
    res.status(200).json({ success: true, data: { id, deleted: true } });
  } catch (err) {
    next(err);
  }
});

router.get('/groups/:id/members', async (req, res, next) => {
  try {
    if (!(await groupRepository.get((req.params as { id: string }).id))) return next(new AppError('NOT_FOUND', 'Group not found.', 404));
    res.status(200).json({ success: true, data: { members: await groupRepository.listMembers((req.params as { id: string }).id) } });
  } catch (err) {
    next(err);
  }
});

router.post('/groups/:id/members', validate(addMembersSchema), async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    if (!(await groupRepository.get(id))) return next(new AppError('NOT_FOUND', 'Group not found.', 404));

    const { uids = [], emails = [] } = req.body as { uids?: string[]; emails?: string[] };
    const added: string[] = [];
    const notFound: string[] = [];

    for (const uid of uids) {
      if (await userRepository.getById(uid)) {
        await userRepository.setAccess(uid, { groupId: id });
        accessService.invalidate(uid);
        added.push(uid);
      } else {
        notFound.push(uid);
      }
    }
    for (const email of emails) {
      const user = await userRepository.getByEmail(email);
      if (user) {
        await userRepository.setAccess(user.uid, { groupId: id });
        accessService.invalidate(user.uid);
        added.push(user.uid);
      } else {
        notFound.push(email);
      }
    }

    await auditRepository.record({
      actor: ACTOR,
      action: 'group.members.add',
      targetType: 'group',
      targetId: id,
      after: { added, notFound },
    });
    res.status(200).json({ success: true, data: { added, notFound } });
  } catch (err) {
    next(err);
  }
});

router.delete('/groups/:id/members/:uid', async (req, res, next) => {
  try {
    const { id, uid } = req.params as { id: string; uid: string };
    const user = await userRepository.getById(uid);
    if (!user || user.groupId !== id) return next(new AppError('NOT_FOUND', 'User is not in this group.', 404));
    await userRepository.setAccess(uid, { groupId: null });
    accessService.invalidate(uid);
    await auditRepository.record({
      actor: ACTOR,
      action: 'group.members.remove',
      targetType: 'group',
      targetId: id,
      after: { uid },
    });
    res.status(200).json({ success: true, data: { uid, groupId: null } });
  } catch (err) {
    next(err);
  }
});

/** ?limit= for list routes: a whole number from 1 to 200, default 50. */
function listLimit(raw: unknown): number {
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 200) : 50;
}

// ─── Audit log ───────────────────────────────────────────────────────────────────

router.get('/audit', async (req, res, next) => {
  try {
    const limit = listLimit(req.query.limit);
    const targetId = typeof req.query.targetId === 'string' ? req.query.targetId : undefined;
    res.status(200).json({ success: true, data: { entries: await auditRepository.list(limit, targetId) } });
  } catch (err) {
    next(err);
  }
});

// ─── Analytics health ────────────────────────────────────────────────────────────

/** Writes one `analytics_selftest` row to BigQuery right now; 200 with ok:false explains a failure. */
router.post('/analytics/selftest', async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await analytics.selfTest() });
  } catch (err) {
    next(err);
  }
});

// ─── Feedback review ─────────────────────────────────────────────────────────────

function oneOf<T extends string>(list: readonly T[], v: unknown): T | undefined {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined;
}

router.get('/feedback', async (req, res, next) => {
  try {
    const filter: FeedbackFilter = {
      rating: oneOf(FEEDBACK_RATINGS, req.query.rating),
      feature: oneOf(FEEDBACK_FEATURES, req.query.feature),
      status: oneOf(FEEDBACK_STATUSES, req.query.status),
      uid: typeof req.query.uid === 'string' ? req.query.uid : undefined,
    };
    const limit = listLimit(req.query.limit);
    res.status(200).json({ success: true, data: { feedback: await feedbackRepository.list(filter, limit) } });
  } catch (err) {
    next(err);
  }
});

router.get('/feedback/:id', async (req, res, next) => {
  try {
    const feedback = await feedbackRepository.get((req.params as { id: string }).id);
    if (!feedback) return next(new AppError('NOT_FOUND', 'No feedback with that id.', 404));
    res.status(200).json({ success: true, data: { feedback } });
  } catch (err) {
    next(err);
  }
});

router.patch('/feedback/:id', validate(feedbackReviewSchema), async (req, res, next) => {
  try {
    const { id } = req.params as { id: string };
    const { status, note } = req.body as { status: (typeof FEEDBACK_STATUSES)[number]; note?: string };
    const feedback = await feedbackRepository.setStatus(id, status, note ?? null);
    if (!feedback) return next(new AppError('NOT_FOUND', 'No feedback with that id.', 404));
    await auditRepository.record({ actor: ACTOR, action: 'feedback.review', targetType: 'feedback', targetId: id, after: { status, note } });
    res.status(200).json({ success: true, data: { feedback } });
  } catch (err) {
    next(err);
  }
});

export default router;
