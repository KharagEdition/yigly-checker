/**
 * Admin API for roles, groups and limits — repositories are mocked.
 */

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, initFirebase: jest.fn() }));
jest.mock('../../src/middleware/admin.middleware', () => ({
  adminMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/repositories/config.repository');
jest.mock('../../src/repositories/blocklist.repository');
jest.mock('../../src/repositories/ai-usage.repository');
jest.mock('../../src/repositories/token-quota.repository');
jest.mock('../../src/repositories/group.repository');
jest.mock('../../src/repositories/limit-override.repository');
jest.mock('../../src/repositories/profile.repository');
jest.mock('../../src/repositories/user.repository');
jest.mock('../../src/repositories/audit.repository');
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: jest.fn().mockResolvedValue({ role: 'user', tier: 'free' }), invalidate: jest.fn(), invalidateAll: jest.fn() },
}));

import express from 'express';
import request from 'supertest';
import adminRouter from '../../src/modules/admin/admin.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { groupRepository } from '../../src/repositories/group.repository';
import { limitOverrideRepository } from '../../src/repositories/limit-override.repository';
import { userRepository } from '../../src/repositories/user.repository';
import { auditRepository } from '../../src/repositories/audit.repository';
import { accessService } from '../../src/services/access.service';

const groups = groupRepository as jest.Mocked<typeof groupRepository>;
const users = userRepository as jest.Mocked<typeof userRepository>;
const overrides = limitOverrideRepository as jest.Mocked<typeof limitOverrideRepository>;
const audit = auditRepository as jest.Mocked<typeof auditRepository>;
const access = accessService as jest.Mocked<typeof accessService>;

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/admin', adminRouter);
  app.use(errorMiddleware);
  return app;
}

describe('Admin access API', () => {
  const app = makeApp();
  beforeEach(() => jest.clearAllMocks());

  describe('groups', () => {
    it('creates a group and records an audit entry', async () => {
      groups.create.mockResolvedValue({ id: 'qa-team', name: 'QA team' } as never);
      const res = await request(app)
        .post('/admin/groups')
        .send({ id: 'qa-team', name: 'QA team', tier: 'paid', limits: { tokensPerDay: null } });
      expect(res.status).toBe(201);
      expect(groups.create).toHaveBeenCalledWith(expect.objectContaining({ id: 'qa-team', createdBy: 'admin-key' }));
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'group.create', targetId: 'qa-team' }));
    });

    it('rejects a bad group id and bad limits', async () => {
      expect((await request(app).post('/admin/groups').send({ id: 'QA Team', name: 'x' })).status).toBe(422);
      expect(
        (await request(app).post('/admin/groups').send({ id: 'qa', name: 'x', limits: { tokensPerDay: -5 } })).status,
      ).toBe(422);
    });

    it('changing a group clears every cached access', async () => {
      groups.get.mockResolvedValue({ id: 'qa-team' } as never);
      groups.update.mockResolvedValue({ id: 'qa-team', limits: { tokensPerDay: 99 } } as never);
      const res = await request(app).patch('/admin/groups/qa-team').send({ limits: { tokensPerDay: 99 } });
      expect(res.status).toBe(200);
      expect(access.invalidateAll).toHaveBeenCalled();
    });

    it('refuses to delete a group that still has members', async () => {
      groups.get.mockResolvedValue({ id: 'qa-team' } as never);
      groups.countMembers.mockResolvedValue(3);
      const res = await request(app).delete('/admin/groups/qa-team');
      expect(res.status).toBe(409);
      expect(groups.delete).not.toHaveBeenCalled();
    });

    it('adds members by uid and by email, reporting the ones it cannot find', async () => {
      groups.get.mockResolvedValue({ id: 'qa-team' } as never);
      users.getById.mockImplementation(async (uid: string) => (uid === 'u1' ? ({ uid: 'u1' } as never) : null));
      users.getByEmail.mockImplementation(async (e: string) => (e === 'a@b.co' ? ({ uid: 'u2' } as never) : null));
      const res = await request(app)
        .post('/admin/groups/qa-team/members')
        .send({ uids: ['u1', 'ghost'], emails: ['a@b.co', 'nobody@x.co'] });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ added: ['u1', 'u2'], notFound: ['ghost', 'nobody@x.co'] });
      expect(users.setAccess).toHaveBeenCalledWith('u1', { groupId: 'qa-team' });
      expect(users.setAccess).toHaveBeenCalledWith('u2', { groupId: 'qa-team' });
      expect(access.invalidate).toHaveBeenCalledWith('u2');
    });

    it('requires at least one member', async () => {
      expect((await request(app).post('/admin/groups/qa-team/members').send({})).status).toBe(422);
    });
  });

  describe('users', () => {
    it('sets a role and records before/after', async () => {
      users.getById.mockResolvedValue({ uid: 'u1', role: 'user' } as never);
      const res = await request(app).patch('/admin/users/u1').send({ role: 'tester', reason: 'QA hire' });
      expect(res.status).toBe(200);
      expect(users.setAccess).toHaveBeenCalledWith('u1', { role: 'tester', groupId: undefined });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'user.access.set',
          before: { role: 'user', groupId: null },
          after: { role: 'tester', groupId: null },
        }),
      );
    });

    it('rejects an unknown role', async () => {
      expect((await request(app).patch('/admin/users/u1').send({ role: 'god' })).status).toBe(422);
    });

    it('will not put a user in a group that does not exist', async () => {
      users.getById.mockResolvedValue({ uid: 'u1' } as never);
      groups.get.mockResolvedValue(null);
      const res = await request(app).patch('/admin/users/u1').send({ groupId: 'nope-team' });
      expect(res.status).toBe(404);
      expect(users.setAccess).not.toHaveBeenCalled();
    });

    it('sets a per-user limit override with a reason', async () => {
      users.getById.mockResolvedValue({ uid: 'u1' } as never);
      overrides.get.mockResolvedValue(null);
      overrides.set.mockResolvedValue({ userId: 'u1' } as never);
      const res = await request(app)
        .put('/admin/users/u1/limits')
        .send({ limits: { tokensPerDay: null }, reason: 'support case 12' });
      expect(res.status).toBe(200);
      expect(access.invalidate).toHaveBeenCalledWith('u1');
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'user.limits.set' }));
    });

    it('demands a reason for an override', async () => {
      expect((await request(app).put('/admin/users/u1/limits').send({ limits: { tokensPerDay: 10 } })).status).toBe(422);
    });

    it('finds a user by email', async () => {
      users.getByEmail.mockResolvedValue({ uid: 'u9' } as never);
      users.getById.mockResolvedValue({ uid: 'u9', email: 'a@b.co' } as never);
      const res = await request(app).get('/admin/users').query({ email: 'a@b.co' });
      expect(res.status).toBe(200);
      expect(res.body.data.user.uid).toBe('u9');
      expect(res.body.data.access).toEqual({ role: 'user', tier: 'free' });
    });
  });
});
