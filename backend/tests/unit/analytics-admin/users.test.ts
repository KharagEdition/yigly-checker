/**
 * User drill-down (plan §10 step 14): POST /users/search, GET /users/:uid, GET /users/:uid/timeline.
 * Consent (only consenting users from the newest snapshot), raw IPs for owner/admin only, codes-only
 * props, strict queries, the opaque cursor, and the pure mapping. Fake BigQuery, fake Firestore.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { Warehouse, type BigQueryPort } from '../../../src/analytics/warehouse/warehouse';
import { createUsersRouter, type UserDirectory } from '../../../src/modules/analytics-admin/users.router';
import {
  decodeCursor,
  detailFrom,
  encodeCursor,
  feedbackFrom,
  hitsFrom,
  parseSearch,
  safeProps,
  timelineItemFrom,
  timelineKind,
  timelinePage,
} from '../../../src/modules/analytics-admin/users.mapping';
import { CFG } from '../analytics-jobs/fake-warehouse';

const NOW = new Date('2026-11-27T06:00:00Z');
type Row = Record<string, unknown>;
type QueryReq = Parameters<BigQueryPort['query']>[0];

/** Consenting users in the newest snapshot. u3 turned analytics off: it is not here at all. */
const SNAPSHOT: Row[] = [
  { uid: 'u1', plan: 'premium', tier: 'premium', role: 'user', computed_at: { value: '2026-11-27T04:00:00.000Z' }, created_at: { value: '2026-10-01T00:00:00.000Z' }, last_seen_at: { value: '2026-11-26T10:00:00.000Z' }, signup_platform: 'android', signup_ip_country: 'IN', age_group: '25-34', gender: 'female', country_stated: 'IN', occupation: 'teacher', tibetan_level: 'native', consent_analytics: true, consent_marketing: false, consent_research: true, words_today: 120, words_month: 4000, word_period: 'month', word_limit: 25000 },
  { uid: 'u2', plan: 'free', tier: 'free', role: 'user', computed_at: { value: '2026-11-27T04:00:00.000Z' }, created_at: { value: '2026-11-01T00:00:00.000Z' }, last_seen_at: { value: '2026-11-20T10:00:00.000Z' }, signup_ip_country: 'NP', words_today: 0, words_month: 50, word_period: 'day', word_limit: 1500 },
];

function fakeWarehouse(extra: { texts?: boolean } = {}) {
  const calls: QueryReq[] = [];
  const port: BigQueryPort = {
    query: jest.fn(async (req: QueryReq) => {
      calls.push(req);
      const q = req.query;
      const p = req.params as Record<string, unknown>;
      if (q.includes('FROM latest_users')) {
        const uids = p.uids as string[];
        return SNAPSHOT.filter((r) => !uids.length || uids.includes(String(r.uid))).slice(0, Number(p.limit));
      }
      if (q.includes('safety.agg_risk')) {
        return (p.uids as string[]).includes('u1')
          ? [{ subject: 'u1', flags: JSON.stringify([{ rule: 'too_fast', label: 'Checks faster than typing', detail: '41 checks in 3 min', points: 40 }]), first_seen: { value: '2026-11-25T00:00:00.000Z' }, last_seen: { value: '2026-11-26T00:00:00.000Z' } }]
          : [];
      }
      if (q.includes('COUNTIF(ts >=')) return [{ last7: 5, last28: 30 }];
      if (q.includes('agg_health')) return [{ uid: 'u1', score: 70, deductions: JSON.stringify([{ code: 'checks_down', label: 'Fewer checks', points: 30, detail: '5 vs usual 12' }]) }];
      if (q.includes('safety.requests')) {
        return [{ ip: '203.0.113.7', ip_country: 'IN', ip_region: 'HP', ip_city: 'Dharamshala', asn_org: 'Example Net', is_datacenter: false, first_seen: { value: '2026-11-01T00:00:00.000Z' }, last_seen: { value: '2026-11-26T00:00:00.000Z' }, requests: 42 }];
      }
      if (q.includes('analytics.feedback')) return [{ ts: { value: '2026-11-20T00:00:00.000Z' }, rating: 'down', issues: ['wrong_fix'], platform: 'web' }];
      if (q.includes('safety.texts')) {
        const page: Row[] = [];
        for (let i = 0; i < Number(p.limit); i++) {
          page.push({ event_id: `e${String(100 - i).padStart(3, '0')}`, event: i % 2 ? 'suggestion_accepted' : 'api_request', ts: { value: `2026-11-26T10:${String(59 - i).padStart(2, '0')}:00.123456Z` }, platform: 'android', props: JSON.stringify({ feature: 'grammar', words: 12, text: 'secret words', source: 'ai' }), request_id: `req_${i}abcdef`, ip_country: 'IN', has_text: extra.texts !== false && i === 0 });
        }
        return page;
      }
      throw new Error(`unexpected query: ${q.slice(0, 80)}`);
    }),
    load: jest.fn(),
    dryRun: jest.fn(async () => 0),
    ensurePartitionedTable: jest.fn(),
  };
  return { warehouse: new Warehouse(port, CFG), calls };
}

function fakeDirectory(optedOutToday: string[] = []): UserDirectory & { searchEmailPrefix: jest.Mock; getMany: jest.Mock; consentingNow: jest.Mock } {
  const all: Record<string, { email: string; name: string; role: string }> = {
    u1: { email: 'pema@example.com', name: 'Pema', role: 'user' },
    u2: { email: 'pema.d@example.com', name: '', role: 'user' },
    u3: { email: 'pemba@example.com', name: 'Pemba', role: 'user' }, // no analytics consent
  };
  return {
    getMany: jest.fn(async (uids: string[]) => new Map(uids.filter((u) => all[u]).map((u) => [u, { uid: u, ...all[u], name: all[u].name || null }]))),
    searchEmailPrefix: jest.fn(async (prefix: string) => Object.keys(all).filter((u) => all[u].email.startsWith(prefix))),
    // Live Firestore consent: u3 never consented; `optedOutToday` turned it off after the snapshot.
    consentingNow: jest.fn(async (uids: string[]) => new Set(uids.filter((u) => u !== 'u3' && !optedOutToday.includes(u)))),
  };
}

function appWith(role: 'analyst' | 'admin' | 'owner', wh = fakeWarehouse(), directory = fakeDirectory(), warehouse: Warehouse | null = wh.warehouse) {
  const app = express();
  app.use(express.json());
  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.staff = { uid: 's1', email: null, role };
    next();
  });
  app.use(createUsersRouter({ getWarehouse: () => warehouse, directory, clock: () => NOW }));
  app.use(errorMiddleware);
  return { app, calls: wh.calls, directory };
}

describe('POST /users/search', () => {
  it('empty q lists the most recently active consenting users, with email, name and flag count', async () => {
    const { app } = appWith('analyst');
    const res = await request(app).post('/users/search').send({ q: '' });
    expect(res.status).toBe(200);
    expect(res.body.data.meta).toMatchObject({ source: 'users_daily', computedAt: '2026-11-27T04:00:00.000Z' });
    expect(res.body.data.data.users).toEqual([
      { uid: 'u1', email: 'pema@example.com', displayName: 'Pema', plan: 'premium', createdAt: '2026-10-01T00:00:00.000Z', lastSeenAt: '2026-11-26T10:00:00.000Z', country: 'IN', riskFlags: 1 },
      { uid: 'u2', email: 'pema.d@example.com', displayName: null, plan: 'free', createdAt: '2026-11-01T00:00:00.000Z', lastSeenAt: '2026-11-20T10:00:00.000Z', country: 'NP', riskFlags: 0 },
    ]);
  });

  it('an email prefix finds only consenting users (u3 has analytics off) and sends uids as a parameter', async () => {
    const { app, calls, directory } = appWith('analyst');
    const res = await request(app).post('/users/search').send({ q: '  PEM ' });
    expect(res.status).toBe(200);
    expect(directory.searchEmailPrefix).toHaveBeenCalledWith('pem', 100);
    expect(res.body.data.data.users.map((u: { uid: string }) => u.uid)).toEqual(['u1', 'u2']);
    const snaps = calls.filter((c) => c.query.includes('FROM latest_users'));
    expect(snaps[0].params.uids).toEqual(['PEM']); // uid-shaped: tried as a uid first
    const snap = snaps[1];
    expect(snap.params.uids).toEqual(['u1', 'u2', 'u3']);
    expect(snap.query).not.toContain('pem');
  });

  it('a uid finds that user; an email prefix with no Firestore match does not fall back to "recent"', async () => {
    expect((await request(appWith('analyst').app).post('/users/search').send({ q: 'u2' })).body.data.data.users.map((u: { uid: string }) => u.uid)).toEqual(['u2']);
    const none = await request(appWith('analyst').app).post('/users/search').send({ q: 'nobody@x.org' });
    expect(none.body.data.data.users).toEqual([]);
  });

  it('someone who turned analytics off after the snapshot is dropped at once (live Firestore check)', async () => {
    const { app } = appWith('analyst', fakeWarehouse(), fakeDirectory(['u2']));
    const res = await request(app).post('/users/search').send({ q: '' });
    expect(res.body.data.data.users.map((u: { uid: string }) => u.uid)).toEqual(['u1']);
  });

  it('422 on a missing or extra body field, or a q over 200 characters', async () => {
    const { app } = appWith('owner');
    expect((await request(app).post('/users/search').send({})).status).toBe(422);
    expect((await request(app).post('/users/search').send({ q: 'a', limit: 5 })).status).toBe(422);
    expect((await request(app).post('/users/search').send({ q: 'x'.repeat(201) })).status).toBe(422);
  });

  it('503 when BigQuery is not configured', async () => {
    const res = await request(appWith('owner', fakeWarehouse(), fakeDirectory(), null).app).post('/users/search').send({ q: '' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('ANALYTICS_UNAVAILABLE');
  });
});

describe('GET /users/:uid', () => {
  it('owner sees everything, including raw IPs; feedback is codes only', async () => {
    const res = await request(appWith('owner').app).get('/users/u1');
    expect(res.status).toBe(200);
    const d = res.body.data.data;
    expect(d).toMatchObject({
      uid: 'u1',
      email: 'pema@example.com',
      displayName: 'Pema',
      plan: 'premium',
      role: 'user',
      signupPlatform: 'android',
      words: { today: 120, month: 4000, monthLimit: 25000 },
      checks: { last7: 5, last28: 30 },
      health: { score: 70 },
      ipHistoryRedacted: false,
      feedback: [{ ts: '2026-11-20T00:00:00.000Z', rating: 1, reason: 'wrong_fix', platform: 'web' }],
    });
    expect(d.profile).toEqual({ ageGroup: '25-34', gender: 'female', country: 'IN', occupation: 'teacher', tibetanLevel: 'native', consent: { analytics: true, marketing: false, research: true } });
    expect(d.ipHistory).toEqual([{ ip: '203.0.113.7', country: 'IN', region: 'HP', city: 'Dharamshala', asnOrg: 'Example Net', isDatacenter: false, firstSeen: '2026-11-01T00:00:00.000Z', lastSeen: '2026-11-26T00:00:00.000Z', requests: 42 }]);
    expect(d.riskFlags).toEqual([{ rule: 'too_fast', label: 'Checks faster than typing', detail: '41 checks in 3 min', firstSeen: '2026-11-25T00:00:00.000Z', lastSeen: '2026-11-26T00:00:00.000Z' }]);
  });

  it('analyst: raw IPs are never queried, the list is empty and marked redacted', async () => {
    const { app, calls } = appWith('analyst');
    const res = await request(app).get('/users/u1');
    expect(res.status).toBe(200);
    expect(res.body.data.data.ipHistory).toEqual([]);
    expect(res.body.data.data.ipHistoryRedacted).toBe(true);
    expect(calls.some((c) => c.query.includes('safety.requests'))).toBe(false);
  });

  it('404 for a user without analytics consent (u3), with no other query run', async () => {
    const { app, calls } = appWith('owner');
    const res = await request(app).get('/users/u3');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(calls).toHaveLength(1);
  });

  it('404 right after an opt-out or account deletion, before the next snapshot', async () => {
    const { app, calls } = appWith('owner', fakeWarehouse(), fakeDirectory(['u1']));
    expect((await request(app).get('/users/u1')).status).toBe(404);
    expect((await request(app).get('/users/u1/timeline')).status).toBe(404);
    expect(calls.some((c) => c.query.includes('safety.requests') || c.query.includes('safety.texts'))).toBe(false);
  });

  it('422 for a bad uid or any query parameter', async () => {
    const { app, calls } = appWith('owner');
    expect((await request(app).get('/users/..')).status).not.toBe(200);
    expect((await request(app).get(`/users/${encodeURIComponent("x' OR 1=1")}`)).status).toBe(422);
    expect((await request(app).get('/users/u1?days=7')).status).toBe(422);
    expect(calls).toHaveLength(0);
  });
});

describe('GET /users/:uid/timeline', () => {
  it('first page: newest first, codes-only props, requestId only where a text is stored, a cursor for more', async () => {
    const { app, calls } = appWith('owner');
    const res = await request(app).get('/users/u1/timeline');
    expect(res.status).toBe(200);
    const { items, nextCursor } = res.body.data.data;
    expect(items).toHaveLength(50);
    expect(items[0]).toEqual({ ts: '2026-11-26T10:59:00.123Z', kind: 'check', name: 'grammar', platform: 'android', props: { feature: 'grammar', words: 12, source: 'ai' }, requestId: 'req_0abcdef', ipCountry: 'IN' });
    expect(items[1].requestId).toBeUndefined();
    expect(JSON.stringify(items)).not.toContain('secret words');
    expect(decodeCursor(nextCursor)).toEqual({ ts: '2026-11-26T10:10:00.123456Z', id: 'e051' });
    const tl = calls.find((c) => c.query.includes('safety.texts'))!;
    expect(tl.params).toMatchObject({ uid: 'u1', cursor_ts: null, cursor_id: null, limit: 50, days: 90 });
    expect(tl.types).toMatchObject({ cursor_ts: 'TIMESTAMP', cursor_id: 'STRING' });
  });

  it('passes the cursor back as parameters; 422 for a cursor this server did not make', async () => {
    const { app, calls } = appWith('owner');
    const cursor = encodeCursor({ ts: '2026-11-26T10:10:00.123456Z', id: 'e051' });
    expect((await request(app).get(`/users/u1/timeline?cursor=${cursor}`)).status).toBe(200);
    expect(calls.find((c) => c.query.includes('safety.texts'))!.params).toMatchObject({ cursor_ts: '2026-11-26T10:10:00.123456Z', cursor_id: 'e051' });
    expect((await request(app).get('/users/u1/timeline?cursor=abc')).status).toBe(422);
    expect((await request(app).get('/users/u1/timeline?before=2026-11-01')).status).toBe(422);
  });

  it('404 for a user without analytics consent, even though old events may carry their id', async () => {
    const { app, calls } = appWith('owner');
    expect((await request(app).get('/users/u3/timeline')).status).toBe(404);
    expect(calls.some((c) => c.query.includes('safety.texts'))).toBe(false);
  });
});

describe('mapping', () => {
  it('parseSearch: empty = recent; @ or dot = email prefix; a uid-shaped query tries both', () => {
    expect(parseSearch('  ')).toEqual([{ kind: 'recent' }]);
    expect(parseSearch('Pema@Ex')).toEqual([{ kind: 'email', prefix: 'pema@ex' }]);
    expect(parseSearch('pema.d')).toEqual([{ kind: 'email', prefix: 'pema.d' }]);
    expect(parseSearch('AbC123')).toEqual([{ kind: 'uid', uid: 'AbC123' }, { kind: 'email', prefix: 'abc123' }]);
    expect(parseSearch('two words')).toEqual([{ kind: 'email', prefix: 'two words' }]);
  });

  it('safeProps keeps short codes and numbers, drops text-ish keys, long or spaced strings and objects', () => {
    expect(
      safeProps({
        feature: 'grammar',
        words: 12,
        accepted: true,
        rule_id: 'bo.particle.gi',
        text: 'x',
        input_text: 'abc',
        comment: 'ok',
        email: 'a@b.c',
        note: 'two words here',
        long: 'x'.repeat(65),
        nested: { a: 1 },
        word: 'ཀ',
        term: 'myword',
        value: 'abc',
        suggestion: 'fixme',
        'bad key': 'v',
      }),
    ).toEqual({ feature: 'grammar', words: 12, accepted: true, rule_id: 'bo.particle.gi' });
    expect(safeProps('not json')).toEqual({});
    expect(safeProps('[1,2]')).toEqual({});
    expect(Object.keys(safeProps(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i]))))).toHaveLength(12);
  });

  it('timelineKind groups events', () => {
    expect(timelineKind('api_request')).toBe('check');
    expect(timelineKind('user_signed_up')).toBe('signin');
    expect(timelineKind('client_error')).toBe('error');
    expect(timelineKind('purchase_failed')).toBe('plan');
    expect(timelineKind('feedback_submitted')).toBe('feedback');
    expect(timelineKind('keyboard_opened')).toBe('event');
  });

  it('cursor round-trips and refuses anything else', () => {
    const c = { ts: '2026-11-26T10:10:00.123456Z', id: 'e-51_x' };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
    expect(decodeCursor('')).toBeNull();
    expect(decodeCursor('%%%')).toBeNull();
    expect(decodeCursor(Buffer.from('["nope","e1"]').toString('base64url'))).toBeNull();
    expect(decodeCursor(Buffer.from('["2026-11-26T10:10:00Z","a b"]').toString('base64url'))).toBeNull();
    expect(decodeCursor(Buffer.from('{"ts":"2026-11-26T10:10:00Z"}').toString('base64url'))).toBeNull();
    // Date.parse accepts these; BigQuery would not (a 500): only ISO UTC passes.
    expect(decodeCursor(Buffer.from('["1","e1"]').toString('base64url'))).toBeNull();
    expect(decodeCursor(Buffer.from('["Dec 1 2026","e1"]').toString('base64url'))).toBeNull();
  });

  it('a short page has no next cursor', () => {
    const rows = [{ event_id: 'e1', event: 'app_opened', ts: { value: '2026-11-26T10:00:00Z' }, props: null }];
    expect(timelinePage(rows, 50).nextCursor).toBeNull();
    expect(timelinePage(rows, 1).nextCursor).not.toBeNull();
    expect(timelineItemFrom({ ...rows[0], platform: 'toaster' }).platform).toBeNull();
  });

  it('a daily word limit is not shown as a month limit; feedback never carries free text', () => {
    const d = detailFrom({ uid: 'u2', user: SNAPSHOT[1], directory: undefined, role: null, checks: undefined, health: undefined, ipRows: [], riskRows: [], feedbackRows: [] });
    expect(d.words).toEqual({ today: 0, month: 50, monthLimit: null });
    expect(d.health).toBeNull();
    expect(d.email).toBeNull();
    expect(feedbackFrom([{ ts: '2026-11-20T00:00:00Z', rating: 'up', issues: ['this is my comment text'], comment: 'secret' }])).toEqual([
      { ts: '2026-11-20T00:00:00.000Z', rating: 5, reason: null, platform: null },
    ]);
  });

  it('hitsFrom: plan from the snapshot, country from the sign-up IP, missing directory entries are null', () => {
    const [h] = hitsFrom([SNAPSHOT[1]], new Map(), []);
    expect(h).toMatchObject({ uid: 'u2', email: null, displayName: null, plan: 'free', country: 'NP', riskFlags: 0 });
  });
});
