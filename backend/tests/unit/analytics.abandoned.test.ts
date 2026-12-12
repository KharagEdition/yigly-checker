// Timeout plan Step 1: a request the client gave up on (phone timeout) used to leave no api_request
// at all, so exactly the slow requests were missing from latency numbers. Now it is recorded on
// 'close' with status 499 and abandoned: true. Every record also carries the detected language and
// a length bucket. The BigQuery sink is a fake; nothing leaves the process.

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { analytics, type EventRow } from '../../src/analytics/analytics.service';
import { apiRequestEvents, CLIENT_CLOSED, lengthBucket } from '../../src/middleware/analytics.middleware';

const written: EventRow[] = [];
const fakeSink = { write: jest.fn(async (rows: EventRow[]) => void written.push(...rows)), ensureTable: jest.fn() };

type FakeRes = Response & { writableFinished: boolean };

function start(body: Record<string, unknown>, path = '/v1/tone/adjust') {
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    writableFinished: false,
    locals: {},
    json(this: FakeRes) { return this; },
  }) as unknown as FakeRes;
  const req = { method: 'POST', originalUrl: path, body, id: 'req-1', headers: {} } as unknown as Request;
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
  analytics._setSinkForTests(fakeSink);
});
afterAll(() => analytics._setSinkForTests(null));

it('length buckets follow the AI time budget steps', () => {
  expect(lengthBucket(null)).toBeNull();
  expect(lengthBucket(100)).toBe('short');
  expect(lengthBucket(101)).toBe('medium');
  expect(lengthBucket(500)).toBe('medium');
  expect(lengthBucket(1500)).toBe('long');
  expect(lengthBucket(1501)).toBe('xlong');
});

it("records a request the client closed before the answer, once, as 499", async () => {
  const res = start({ text: 'Please make this simpler.', language: 'auto' });
  res.emit('close');
  res.emit('close');
  const [e] = await events();
  expect(await events()).toHaveLength(1);
  expect(e.props).toMatchObject({ status: CLIENT_CLOSED, ok: false, abandoned: true, length_bucket: 'short', detected_language: 'en', language: 'auto' });
  expect(JSON.stringify(e)).not.toContain('Please make this simpler');
});

it('a normal answer is recorded once, not abandoned, with the detected language', async () => {
  const res = start({ text: 'བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།' });
  res.emit('finish');
  res.writableFinished = true;
  res.emit('close');
  const all = await events();
  expect(all).toHaveLength(1);
  expect(all[0].props).toMatchObject({ status: 200, ok: true, abandoned: false, detected_language: 'bo', length_bucket: 'short' });
});
