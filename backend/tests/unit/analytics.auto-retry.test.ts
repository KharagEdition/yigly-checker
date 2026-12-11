// The api_request event says whether a request is the app's own silent repeat of an action (same
// Idempotency-Key, timeout plan Step 1), so the staff dashboard can tell it apart from a person running
// the action again after a slow answer. Only a boolean is recorded, never the key. The BigQuery sink is
// a fake; nothing leaves the process.

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));

import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { analytics, type EventRow } from '../../src/analytics/analytics.service';
import { MAX_ENTRIES, repeatKeys, TTL_MS } from '../../src/analytics/repeat-keys';
import { apiRequestEvents } from '../../src/middleware/analytics.middleware';
import { MAX_ENTRIES as IDEMPOTENCY_MAX_ENTRIES, TTL_MS as IDEMPOTENCY_TTL_MS } from '../../src/utils/idempotency';

const written: EventRow[] = [];
const fakeSink = { write: jest.fn(async (rows: EventRow[]) => void written.push(...rows)), ensureTable: jest.fn() };

type FakeRes = Response & { writableFinished: boolean };

function run(headers: Record<string, string>, path = '/v1/tone/adjust', id = randomUUID()) {
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    writableFinished: false,
    locals: {},
    json(this: FakeRes) { return this; },
  }) as unknown as FakeRes;
  const req = { method: 'POST', originalUrl: path, body: { text: 'Make this friendlier.' }, id, headers } as unknown as Request;
  apiRequestEvents(req, res, jest.fn());
  return res;
}

async function events(): Promise<EventRow[]> {
  await new Promise((r) => setTimeout(r, 20));
  await analytics.flush();
  return written.filter((e) => e.event === 'api_request');
}

beforeEach(() => {
  written.length = 0;
  repeatKeys._clearForTests();
  analytics._setSinkForTests(fakeSink);
});
afterAll(() => analytics._setSinkForTests(null));

describe('repeatKeys.observe', () => {
  it('null without a valid key, false the first time, true for a repeat of the same task', () => {
    const key = randomUUID();
    expect(repeatKeys.observe('tone', undefined)).toBeNull();
    expect(repeatKeys.observe('tone', 'short')).toBeNull();
    expect(repeatKeys.observe('tone', ['a', 'b'])).toBeNull();
    expect(repeatKeys.observe('tone', key, 1_000)).toBe(false);
    expect(repeatKeys.observe('tone', key, 2_000)).toBe(true);
    // The same key on another task is a different action.
    expect(repeatKeys.observe('grammar', key, 2_000)).toBe(false);
  });

  it('forgets a key after the TTL', () => {
    const key = randomUUID();
    expect(repeatKeys.observe('tone', key, 0)).toBe(false);
    expect(repeatKeys.observe('tone', key, TTL_MS + 1)).toBe(false);
  });

  it('stays bounded', () => {
    for (let i = 0; i < MAX_ENTRIES + 50; i++) repeatKeys.observe('tone', `key-${String(i).padStart(8, '0')}`, 0);
    expect(repeatKeys._sizeForTests()).toBeLessThanOrEqual(MAX_ENTRIES);
  });

  it('does not remember a task built from an unknown, long or odd path (entries stay small)', () => {
    const key = randomUUID();
    expect(repeatKeys.observe(`try_${'a'.repeat(5000)}`, key, 0)).toBeNull();
    expect(repeatKeys.observe('try_<script>', key, 0)).toBeNull();
    expect(repeatKeys._sizeForTests()).toBe(0);
    expect(repeatKeys.observe('try_grammar', key, 0)).toBe(false);
    expect(repeatKeys._sizeForTests()).toBe(1);
  });

  it('uses the charge-once window and cap, so the two cannot drift apart', () => {
    expect(TTL_MS).toBe(IDEMPOTENCY_TTL_MS);
    expect(MAX_ENTRIES).toBe(IDEMPOTENCY_MAX_ENTRIES);
  });
});

describe('api_request auto_retry', () => {
  it("marks the app's repeat with the same Idempotency-Key, and never records the key", async () => {
    const key = randomUUID();
    const first = run({ 'idempotency-key': key });
    first.emit('close'); // the phone gave up on the first try
    const second = run({ 'idempotency-key': key });
    second.emit('finish');
    const all = await events();
    expect(all.map((e) => (e.props as Record<string, unknown>).auto_retry)).toEqual([false, true]);
    expect(JSON.stringify(all)).not.toContain(key);
  });

  it('a new key is a new action (the person ran it again), and no key records null', async () => {
    run({ 'idempotency-key': randomUUID() }).emit('finish');
    run({ 'idempotency-key': randomUUID() }).emit('finish');
    run({}).emit('finish');
    const all = await events();
    expect(all.map((e) => (e.props as Record<string, unknown>).auto_retry)).toEqual([false, false, null]);
  });
});
