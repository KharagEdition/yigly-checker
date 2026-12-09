// Security audit 2026-11-04 — DATA-11 regression: BigQuery partitions expire, old feedback text is
// stripped (verdict kept), old audit entries go, and the daily job runs every step even if one fails.

const mockCreateTable = jest.fn();
const mockSetMetadata = jest.fn();
const mockGetMetadata = jest.fn();
const mockExists = jest.fn();
const mockQuery = jest.fn();
jest.mock('@google-cloud/bigquery', () => ({
  BigQuery: jest.fn().mockImplementation(() => ({
    projectId: 'demo-project',
    query: (...a: unknown[]) => mockQuery(...a),
    dataset: () => ({
      createTable: (...a: unknown[]) => mockCreateTable(...a),
      table: () => ({
        exists: () => mockExists(),
        getMetadata: () => mockGetMetadata(),
        setMetadata: (...a: unknown[]) => mockSetMetadata(...a),
        insert: jest.fn(),
      }),
    }),
  })),
}));

// A tiny in-memory Firestore: enough for where(<=, <, ==).limit().get() and batches.
type Doc = Record<string, unknown>;
const db = new Map<string, Map<string, Doc>>();
function coll(name: string) {
  if (!db.has(name)) db.set(name, new Map());
  return db.get(name)!;
}
function query(name: string, filters: Array<[string, string, unknown]> = [], max = Infinity) {
  return {
    where: (f: string, op: string, v: unknown) => query(name, [...filters, [f, op, v]], max),
    limit: (n: number) => query(name, filters, n),
    get: async () => {
      const docs = [...coll(name).entries()]
        .filter(([, d]) =>
          filters.every(([f, op, v]) => {
            const x = d[f] as string | null | undefined;
            if (x === undefined || x === null) return false;
            return op === '<=' ? x <= (v as string) : op === '<' ? x < (v as string) : x === v;
          }),
        )
        .slice(0, max)
        .map(([id, d]) => ({ id, ref: { name, id }, data: () => d }));
      return { empty: docs.length === 0, size: docs.length, docs };
    },
  };
}
jest.mock('../../../src/config/firebase', () => ({
  firebaseAuth: {},
  firestoreDb: {
    collection: (name: string) => ({ ...query(name), doc: (id: string) => ({ id }) }),
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        update: (ref: { name: string; id: string }, v: Doc) =>
          ops.push(() => coll(ref.name).set(ref.id, { ...coll(ref.name).get(ref.id), ...v })),
        delete: (ref: { name: string; id: string }) => ops.push(() => coll(ref.name).delete(ref.id)),
        commit: async () => ops.forEach((op) => op()),
      };
    },
  },
}));
const mockRetry = jest.fn();
jest.mock('../../../src/modules/user/account.service', () => ({
  accountService: { retryPendingErasures: () => mockRetry() },
}));

import { BigQuerySink, PARTITION_EXPIRATION_MS } from '../../../src/analytics/bigquery.sink';
import { feedbackRepository } from '../../../src/repositories/feedback.repository';
import { retentionService, AUDIT_LOG_RETENTION_DAYS } from '../../../src/services/retention.service';
import { analytics } from '../../../src/analytics/analytics.service';
import { FEEDBACK_TEXT_RETENTION_DAYS } from '../../../src/domain/feedback';

const DAY = 86_400_000;
const INJECTION = "u1' OR '1'='1";

beforeEach(() => {
  jest.clearAllMocks();
  db.clear();
  mockRetry.mockResolvedValue(0);
});

describe('DATA-11: BigQuery retention', () => {
  it('creates tables with a partition expiry of about 13 months', async () => {
    mockExists.mockResolvedValue([false]);
    await new BigQuerySink('analytics', 'events', 'feedback').write([{ event_id: 'e1' } as never]);
    expect(PARTITION_EXPIRATION_MS).toBe(400 * DAY);
    expect(mockCreateTable).toHaveBeenCalledWith(
      'events',
      expect.objectContaining({ timePartitioning: expect.objectContaining({ expirationMs: String(400 * DAY) }) }),
    );
  });

  it('adds the expiry to a table made before retention existed', async () => {
    mockExists.mockResolvedValue([true]);
    mockGetMetadata.mockResolvedValue([{ schema: { fields: [] }, timePartitioning: { type: 'DAY', field: 'ts' } }]);
    await new BigQuerySink('analytics', 'events', 'feedback').write([{ event_id: 'e1' } as never]);
    expect(mockSetMetadata).toHaveBeenCalledWith({
      timePartitioning: { type: 'DAY', field: 'ts', expirationMs: String(PARTITION_EXPIRATION_MS) },
    });
  });

  it('nulls feedback text columns older than the text retention', async () => {
    mockQuery.mockResolvedValue([[]]);
    await new BigQuerySink('analytics', 'events', 'feedback').stripOldFeedbackText();
    const q = mockQuery.mock.calls[0][0];
    expect(q.query).toMatch(/^UPDATE `demo-project\.analytics\.feedback` SET comment = NULL, input_text = NULL/);
    expect(q.params).toEqual({ days: FEEDBACK_TEXT_RETENTION_DAYS });
  });

  it('erases a user with a query parameter, never by building SQL from the uid', async () => {
    mockQuery.mockResolvedValue([[]]);
    mockExists.mockResolvedValue([true]);
    mockGetMetadata.mockResolvedValue([{ schema: { fields: [] }, timePartitioning: { type: 'DAY', field: 'ts', expirationMs: String(PARTITION_EXPIRATION_MS) } }]);
    await new BigQuerySink('analytics', 'events', 'feedback', 'check_results').eraseUser(INJECTION);
    // events, feedback, the rules-vs-AI check_results (step 4), and the job-built users_daily,
    // identities, agg_health, agg_usage (plan §10 steps 10, 12)
    expect(mockQuery).toHaveBeenCalledTimes(7);
    expect(mockQuery.mock.calls.map(([q]) => q.query)).toEqual([
      'DELETE FROM `demo-project.analytics.events` WHERE user_id = @uid',
      'DELETE FROM `demo-project.analytics.feedback` WHERE user_id = @uid',
      'DELETE FROM `demo-project.analytics.check_results` WHERE user_id = @uid',
      'DELETE FROM `demo-project.analytics.users_daily` WHERE uid = @uid',
      'DELETE FROM `demo-project.analytics.identities` WHERE user_id = @uid',
      'DELETE FROM `demo-project.analytics.agg_health` WHERE uid = @uid',
      'DELETE FROM `demo-project.analytics.agg_usage` WHERE uid = @uid',
    ]);
    for (const [q] of mockQuery.mock.calls) expect(q.params).toEqual({ uid: INJECTION });
  });

  it('erasure skips a job table that does not exist yet, but fails on any other error', async () => {
    mockExists.mockResolvedValue([true]);
    mockGetMetadata.mockResolvedValue([{ schema: { fields: [] }, timePartitioning: { type: 'DAY', field: 'ts', expirationMs: String(PARTITION_EXPIRATION_MS) } }]);
    mockQuery
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockRejectedValueOnce(Object.assign(new Error('Not found: Table demo-project:analytics.users_daily'), { code: 404 }))
      .mockResolvedValueOnce([[]]);
    await expect(new BigQuerySink('analytics', 'events', 'feedback', 'check_results').eraseUser('u1')).resolves.toBeUndefined();

    mockQuery.mockReset();
    mockQuery
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockRejectedValueOnce(new Error('UPDATE or DELETE statement over table would affect rows in the streaming buffer'));
    await expect(new BigQuerySink('analytics', 'events', 'feedback', 'check_results').eraseUser('u1')).rejects.toThrow(/streaming buffer/);
  });

  it('erasing a user creates check_results first when it does not exist yet, so the DELETE cannot fail every retry', async () => {
    mockQuery.mockResolvedValue([[]]);
    mockExists.mockResolvedValue([false]);
    await new BigQuerySink('analytics', 'events', 'feedback', 'check_results').eraseUser('u1');
    expect(mockCreateTable).toHaveBeenCalledWith('check_results', expect.objectContaining({ clustering: { fields: ['language', 'endpoint', 'provider'] } }));
    expect(mockCreateTable.mock.invocationCallOrder[0]).toBeLessThan(mockQuery.mock.invocationCallOrder[0]);
  });
});

describe('DATA-11: Firestore feedback text retention', () => {
  it('strips the text of expired records and keeps the verdict', async () => {
    const now = new Date('2027-06-01T00:00:00Z');
    coll('feedback').set('old', {
      rating: 'down',
      issues: ['missed_error'],
      inputText: 'secret',
      comment: 'c',
      suggestions: [{}],
      textExpiresAt: '2027-05-01T00:00:00.000Z',
    });
    coll('feedback').set('new', { rating: 'down', inputText: 'recent', textExpiresAt: '2027-12-01T00:00:00.000Z' });
    expect(await feedbackRepository.stripExpiredText(now)).toBe(1);
    expect(coll('feedback').get('old')).toMatchObject({
      rating: 'down',
      issues: ['missed_error'],
      inputText: null,
      comment: null,
      suggestions: null,
      textExpiresAt: null,
    });
    expect(coll('feedback').get('new')).toMatchObject({ inputText: 'recent' });
    expect(await feedbackRepository.stripExpiredText(now)).toBe(0); // not picked up twice
  });

  it('backfills an expiry for records written before textExpiresAt existed', async () => {
    coll('feedback').set('legacy', { createdAt: '2026-01-01T00:00:00.000Z', inputText: 'secret' });
    coll('feedback').set('verdict-only', { createdAt: '2026-01-01T00:00:00.000Z', inputText: null });
    expect(await feedbackRepository.backfillTextExpiry()).toBe(1);
    expect(coll('feedback').get('legacy')!.textExpiresAt).toBe(
      new Date(Date.parse('2026-01-01T00:00:00.000Z') + FEEDBACK_TEXT_RETENTION_DAYS * DAY).toISOString(),
    );
  });
});

describe('DATA-11: daily retention job', () => {
  it('deletes audit entries older than two years and keeps newer ones', async () => {
    const now = new Date('2028-01-01T00:00:00Z');
    coll('audit_log').set('old', { createdAt: new Date(now.getTime() - (AUDIT_LOG_RETENTION_DAYS + 1) * DAY).toISOString() });
    coll('audit_log').set('new', { createdAt: new Date(now.getTime() - DAY).toISOString() });
    const result = await retentionService.run(now);
    expect(result.auditLogDeleted).toBe(1);
    expect([...coll('audit_log').keys()]).toEqual(['new']);
    expect(mockRetry).toHaveBeenCalled();
  });

  it('runs every step when one fails and reports not ok', async () => {
    const spy = jest.spyOn(analytics, 'stripOldFeedbackText').mockRejectedValue(new Error('bq down'));
    mockRetry.mockRejectedValue(new Error('firestore down'));
    const result = await retentionService.run(new Date());
    expect(result).toMatchObject({ bigqueryFeedbackText: 'failed', erasuresPending: null, auditLogDeleted: 0, ok: false });
    spy.mockRestore();
  });
});
