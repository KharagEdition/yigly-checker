/**
 * The warehouse: SQL only with @parameters, table names only from known placeholders, a bytes cap
 * on every query. A fake BigQueryPort stands in for Google.
 */
import fs from 'fs';
import { renderSql, sqlParamNames, Warehouse } from '../../../src/analytics/warehouse/warehouse';
import { CFG, fakePort } from './fake-warehouse';

describe('renderSql', () => {
  it('turns known placeholders into backticked table names, safety tables into the safety dataset', () => {
    expect(renderSql('SELECT 1 FROM {{events}} JOIN {{safety_requests}} JOIN {{agg_funnel}}', CFG)).toBe(
      'SELECT 1 FROM `yigly-checker.analytics.events` JOIN `yigly-checker.safety.requests` JOIN `yigly-checker.analytics.agg_funnel`',
    );
  });

  it('refuses unknown placeholders, bad identifiers and ${} interpolation', () => {
    expect(() => renderSql('SELECT 1 FROM {{users}}', CFG)).toThrow(/Unknown table/);
    expect(() => renderSql('SELECT 1 FROM {{agg_x; DROP TABLE y}}', CFG)).toThrow(/Unknown table/);
    expect(() => renderSql('SELECT 1 FROM {{events}}', { ...CFG, analyticsDataset: 'a`b' })).toThrow(/Invalid BigQuery dataset/);
    expect(() => renderSql('SELECT 1 FROM {{events}}', { ...CFG, projectId: 'x.y' })).toThrow(/Invalid BigQuery project/);
    expect(() => renderSql("SELECT '${x}'", CFG)).toThrow(/parameters/);
  });
});

describe('sqlParamNames', () => {
  it('finds @params, ignoring string literals and comments', () => {
    expect(sqlParamNames("SELECT @a, '@notaparam', @b -- @comment\n WHERE x = @a")).toEqual(['a', 'b']);
    // A quote inside a comment does not hide the parameters after it; "--" inside a string is not a comment.
    expect(sqlParamNames("-- the user's text\nSELECT @c, '--x', @d")).toEqual(['c', 'd']);
    expect(sqlParamNames('SELECT /* @no */ @e, "@no", `a@b` FROM t WHERE x = @f')).toEqual(['e', 'f']);
  });
});

describe('Warehouse.query', () => {
  it('passes values as parameters with the bytes cap and location', async () => {
    const { port, calls } = fakePort([{ n: 1 }]);
    const w = new Warehouse(port, CFG);
    const rows = await w.query({ sql: 'SELECT COUNT(*) n FROM {{events}} WHERE ts >= @since AND platform = @platform', params: { since: new Date(0), platform: "web' OR 1=1 --" } });
    expect(rows).toEqual([{ n: 1 }]);
    expect(calls.query[0]).toMatchObject({
      query: 'SELECT COUNT(*) n FROM `yigly-checker.analytics.events` WHERE ts >= @since AND platform = @platform',
      params: { platform: "web' OR 1=1 --" },
      maximumBytesBilled: '5000000000',
      location: 'US',
    });
  });

  it('refuses a missing or an unused parameter (a dropped filter would scan everything)', async () => {
    const w = new Warehouse(fakePort().port, CFG);
    await expect(w.query({ sql: 'SELECT 1 FROM {{events}} WHERE ts >= @since', params: {} })).rejects.toThrow(/missing since/);
    await expect(w.query({ sql: 'SELECT 1', params: { since: 1 } })).rejects.toThrow(/unused since/);
  });

  it('writes to a destination table only by a checked name', async () => {
    const { port, calls } = fakePort();
    const w = new Warehouse(port, CFG);
    await w.query({ sql: 'SELECT 1 AS x', params: {}, destinationTable: 'agg_funnel' });
    expect(calls.query[0].destination).toEqual({ dataset: 'analytics', table: 'agg_funnel' });
    await expect(w.query({ sql: 'SELECT 1', params: {}, destinationTable: 'agg`; DROP' })).rejects.toThrow(/Invalid BigQuery table/);
  });
});

describe('Warehouse.replaceRows', () => {
  it('loads NDJSON into one day partition and removes the temp file', async () => {
    const { port, calls } = fakePort();
    const w = new Warehouse(port, CFG);
    await w.replaceRows('users_daily', [{ name: 'day', type: 'DATE' }], [{ day: '2026-11-27' }, { day: '2026-11-27' }], {
      partitionDay: '2026-11-27',
      description: 'x',
    });
    expect(calls.load[0].target).toEqual({ dataset: 'analytics', table: 'users_daily$20261127' });
    expect(calls.load[0].content.trim().split('\n')).toHaveLength(2);
    const file = (port.load as jest.Mock).mock.calls[0][1] as string;
    expect(fs.existsSync(file)).toBe(false);
  });

  it('refuses a malformed partition day', async () => {
    const w = new Warehouse(fakePort().port, CFG);
    await expect(w.replaceRows('users_daily', [], [], { partitionDay: '2026-11-27; x', description: 'x' })).rejects.toThrow(/partition day/);
  });
});
