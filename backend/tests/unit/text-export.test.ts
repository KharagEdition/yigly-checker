/**
 * The owner's export tool for stored texts (src/safety/text-export.ts, scripts/export-texts.ts):
 * argument checks, the query and its research filter, where it may write, decryption with key
 * rotation, rows that do not decrypt, and that it prints counts only (never text or key).
 * BigQuery is a fake async iterable; nothing touches the network.
 */
import { randomBytes } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { env } from '../../src/config/env';
import { textCrypto } from '../../src/safety/text-crypto';
import { encryptWithKeys, parseTextKeys, type TextKeys } from '../../src/safety/text-crypto-core';
import {
  buildQuery,
  checkKey,
  outputProblem,
  parseArgs,
  runCli,
  type CliDeps,
  type ExportOptions,
  type RawTextRow,
} from '../../src/safety/text-export';

const K1 = randomBytes(32).toString('base64');
const K2 = randomBytes(32).toString('base64');
const keysOf = (raw: string): TextKeys => parseTextKeys(raw).keys!;
const V1 = keysOf(`v1:${K1}`);
const V2 = keysOf(`v2:${K2}`);
const SECRET_TEXT = 'Thiss is my privat text';

const BASE = ['--from', '2026-12-01', '--to', '2026-12-31', '--project', 'yigly-test'];

function row(keys: TextKeys, id: string, over: Partial<RawTextRow> = {}): RawTextRow {
  const enc = (plain: string | null, col: string) => encryptWithKeys(keys, plain, id, col);
  return {
    request_id: id,
    ts: { value: '2026-12-02T10:00:00.000Z' },
    uid: 'user-1',
    feature: 'grammar',
    language: 'en',
    input_enc: enc(JSON.stringify({ text: SECRET_TEXT }), 'input_enc'),
    output_enc: enc('{"corrected":"This is my private text"}', 'output_enc'),
    rules_enc: null,
    ai_enc: enc('[]', 'ai_enc'),
    key_version: keys.current.version,
    research_ok: true,
    under_18: false,
    superseded: 3,
    ...over,
  };
}

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yigly-export-'));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function deps(rows: RawTextRow[] | (() => AsyncIterable<RawTextRow>), envVars: NodeJS.ProcessEnv) {
  const out: string[] = [];
  const err: string[] = [];
  const queries: Array<{ query: string; params: Record<string, string | number>; location: string }> = [];
  const makeSource = jest.fn(() => ({
    createQueryStream: (q: (typeof queries)[number]) => {
      queries.push(q);
      return typeof rows === 'function'
        ? rows()
        : (async function* () {
            yield* rows;
          })();
    },
  }));
  const d: CliDeps = { env: envVars, makeSource, out: (l) => out.push(l), err: (l) => err.push(l) };
  return { d, out, err, queries, makeSource };
}

describe('parseArgs', () => {
  it('defaults to research rows only, no uid, dataset safety, location US', () => {
    const c = parseArgs([...BASE, '--out', 'x.jsonl'], {});
    expect(c).toEqual({
      kind: 'export',
      options: {
        from: '2026-12-01', to: '2026-12-31', out: 'x.jsonl', project: 'yigly-test', dataset: 'safety',
        location: 'US', researchOnly: true, feature: null, limit: null, withUid: false,
      },
    });
  });

  it('takes the project from the environment', () => {
    const c = parseArgs(['--from', '2026-12-01', '--to', '2026-12-01', '--out', 'x'], { GOOGLE_CLOUD_PROJECT: 'yigly-prod-1' });
    expect(c.kind === 'export' && c.options.project).toBe('yigly-prod-1');
  });

  it.each([
    [['--from', '2026-13-01', '--to', '2026-12-31', '--out', 'x', '--project', 'yigly-test'], '--from'],
    [['--from', '2026-12-31', '--to', '2026-12-01', '--out', 'x', '--project', 'yigly-test'], 'before'],
    [[...BASE], '--out'],
    [[...BASE, '--out', 'x', '--dataset', 'safety`; DROP'], '--dataset'],
    [['--from', '2026-12-01', '--to', '2026-12-31', '--out', 'x', '--project', 'a`.b'], '--project'],
    [[...BASE, '--out', 'x', '--feature', "x' OR 1=1"], '--feature'],
    [[...BASE, '--out', 'x', '--limit', '0'], '--limit'],
    [[...BASE, '--out', 'x', '--key', 'v1:abc'], 'never from the command line'],
    [[...BASE, '--out', 'x', '--bogus'], 'unknown option'],
    [['--check-key', '--out', 'x'], 'no other options'],
  ])('refuses %p', (argv, why) => {
    expect(() => parseArgs(argv, {})).toThrow(why);
  });

  it('knows help and --check-key', () => {
    expect(parseArgs([], {})).toEqual({ kind: 'help' });
    expect(parseArgs(['--check-key'], {})).toEqual({ kind: 'check-key' });
  });
});

describe('buildQuery', () => {
  const o = (over: Partial<ExportOptions> = {}): ExportOptions => ({
    from: '2026-12-01', to: '2026-12-31', out: 'x', project: 'yigly-test', dataset: 'safety', location: 'US',
    researchOnly: true, feature: null, limit: null, withUid: false, ...over,
  });

  it('filters research rows by default, with the dates as parameters, last day included', () => {
    const q = buildQuery(o());
    expect(q.query).toContain('FROM `yigly-test.safety.texts`');
    expect(q.query).toContain('research_ok = TRUE');
    expect(q.query).toContain('under_18 IS NOT TRUE');
    expect(q.query).toContain('TIMESTAMP_ADD(TIMESTAMP(@to), INTERVAL 1 DAY)');
    expect(q.params).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(q.query).not.toMatch(/superseded\s*(=|>|IS)/); // a count of replaced drafts, not a filter
  });

  it('drops the research filter only when asked; feature and limit are parameters', () => {
    const q = buildQuery(o({ researchOnly: false, feature: 'tone', limit: 10 }));
    expect(q.query).not.toContain('research_ok = TRUE');
    expect(q.query).toContain('feature = @feature');
    expect(q.query).toMatch(/LIMIT @limit$/);
    expect(q.params).toMatchObject({ feature: 'tone', limit: 10 });
  });
});

describe('outputProblem', () => {
  it('allows a new file in a plain local folder', () => {
    expect(outputProblem(path.join(tmp, 'texts.jsonl'))).toBeNull();
  });

  it('refuses inside a git repository (this repo, and any folder with .git above it)', () => {
    expect(outputProblem(path.resolve(__dirname, 'texts.jsonl'))).toContain('git repository');
    fs.mkdirSync(path.join(tmp, 'other', '.git'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'other', 'deep'));
    expect(outputProblem(path.join(tmp, 'other', 'deep', 'x.jsonl'))).toContain('git repository');
  });

  it('refuses synced cloud folders, existing files and missing folders', () => {
    fs.mkdirSync(path.join(tmp, 'OneDrive - Personal', 'data'), { recursive: true });
    expect(outputProblem(path.join(tmp, 'OneDrive - Personal', 'data', 'x.jsonl'))).toContain('cloud drive');
    fs.mkdirSync(path.join(tmp, 'Dropbox'));
    expect(outputProblem(path.join(tmp, 'Dropbox', 'x.jsonl'))).toContain('cloud drive');
    fs.writeFileSync(path.join(tmp, 'old.jsonl'), '');
    expect(outputProblem(path.join(tmp, 'old.jsonl'))).toContain('already exists');
    expect(outputProblem(path.join(tmp, 'nope', 'x.jsonl'))).toContain('does not exist');
  });
});

describe('checkKey', () => {
  it('names the versions, never the key', () => {
    const r = checkKey(`v2:${K2},v1:${K1}`);
    expect(r.ok).toBe(true);
    expect(r.message).toContain('new rows use v2; it can read v2, v1');
    expect(r.message).not.toContain(K1);
    expect(r.message).not.toContain(K2);
  });

  it('explains the usual copy mistakes without echoing the value', () => {
    const noPrefix = checkKey(K1);
    expect(noPrefix.ok).toBe(false);
    expect(noPrefix.message).toContain('"v1:"');
    expect(noPrefix.message).not.toContain(K1);
    expect(checkKey(`"v1:${K1}"`).message).toContain('remove the quotes');
    expect(checkKey(undefined).message).toContain('not set');
  });
});

describe('runCli export', () => {
  it('writes decrypted JSONL for research rows, counts the rest, prints counts only', async () => {
    const rows = [
      row(V1, 'r1'),
      row(V2, 'r2', { feature: 'tone', ts: '2026-12-03T00:00:00Z' }),
      { ...row(V1, 'r3'), request_id: 'r3-moved' }, // ciphertext bound to r3: will not decrypt
      row(keysOf(`v9:${randomBytes(32).toString('base64')}`), 'r4'), // key version not given
      row(V1, 'r5', { research_ok: false }), // the query should not return it; skipped anyway
      row(V1, 'r6', { under_18: true }),
    ];
    const out = path.join(tmp, 'texts.jsonl');
    const t = deps(rows, { SAFETY_TEXT_KEY: `v2:${K2},v1:${K1}` });
    const code = await runCli([...BASE, '--out', out], t.d);

    expect(code).toBe(0);
    const lines = fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.map((l) => l.request_id)).toEqual(['r1', 'r2']);
    expect(lines[0]).toEqual({
      request_id: 'r1', ts: '2026-12-02T10:00:00.000Z', feature: 'grammar', language: 'en',
      research_ok: true, under_18: false, superseded: 3,
      input: JSON.stringify({ text: SECRET_TEXT }), output: '{"corrected":"This is my private text"}', rules: null, ai: '[]',
    });
    expect(lines[0]).not.toHaveProperty('uid');
    expect(lines[1].ts).toBe('2026-12-03T00:00:00Z');

    expect(JSON.parse(t.out[0])).toEqual({
      rows: 6, written: 2, unknown_key: 1, unreadable: 1, skipped: 2, by_feature: { grammar: 1, tone: 1 },
    });
    const printed = [...t.out, ...t.err].join('\n');
    expect(printed).not.toContain('privat');
    expect(printed).not.toContain(K1);
    expect(printed).not.toContain(K2);
    expect(t.queries[0].location).toBe('US');
    expect(t.queries[0].query).toContain('research_ok = TRUE');
  });

  it('adds uid and non-research rows only when asked, with a warning', async () => {
    const out = path.join(tmp, 'all.jsonl');
    const t = deps([row(V1, 'r1', { research_ok: false })], { SAFETY_TEXT_KEY: `v1:${K1}` });
    expect(await runCli([...BASE, '--out', out, '--with-uid', '--include-non-research'], t.d)).toBe(0);
    const [line] = fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(line).toMatchObject({ request_id: 'r1', uid: 'user-1', research_ok: false });
    expect(t.out.join('\n')).toContain('WITHOUT research consent');
    expect(t.queries[0].query).not.toContain('research_ok = TRUE');
  });

  it('reads rows written by the backend (textCrypto) with the same key', async () => {
    (env as { SAFETY_TEXT_KEY?: string }).SAFETY_TEXT_KEY = `v1:${K1}`;
    textCrypto._resetForTests();
    try {
      const r = row(V1, 'r1', { input_enc: textCrypto.encrypt('backend text', 'r1', 'input_enc') });
      const out = path.join(tmp, 'b.jsonl');
      const t = deps([r], { SAFETY_TEXT_KEY: `v1:${K1}` });
      expect(await runCli([...BASE, '--out', out], t.d)).toBe(0);
      expect(JSON.parse(fs.readFileSync(out, 'utf8')).input).toBe('backend text');
    } finally {
      (env as { SAFETY_TEXT_KEY?: string }).SAFETY_TEXT_KEY = undefined;
      textCrypto._resetForTests();
    }
  });

  it('stops before BigQuery without a valid key or with a bad output path', async () => {
    const noKey = deps([], {});
    expect(await runCli([...BASE, '--out', path.join(tmp, 'x.jsonl')], noKey.d)).toBe(1);
    expect(noKey.err[0]).toContain('not set');

    const inRepo = deps([], { SAFETY_TEXT_KEY: `v1:${K1}` });
    expect(await runCli([...BASE, '--out', path.resolve(__dirname, 'leak.jsonl')], inRepo.d)).toBe(1);
    expect(inRepo.err[0]).toContain('git repository');
    expect(fs.existsSync(path.resolve(__dirname, 'leak.jsonl'))).toBe(false);

    expect(noKey.makeSource).not.toHaveBeenCalled();
    expect(inRepo.makeSource).not.toHaveBeenCalled();
  });

  it('deletes the partial file when the read fails midway', async () => {
    const out = path.join(tmp, 'partial.jsonl');
    const t = deps(
      async function* () {
        yield row(V1, 'r1');
        throw new Error('Access Denied: Table yigly-test:safety.texts');
      },
      { SAFETY_TEXT_KEY: `v1:${K1}` },
    );
    expect(await runCli([...BASE, '--out', out], t.d)).toBe(1);
    expect(fs.existsSync(out)).toBe(false);
    expect(t.err[0]).toContain('Access Denied');
    expect(t.err.join('\n')).not.toContain('privat');
  });

  it('wrong usage exits 2 with the usage text; --check-key exits 0 or 1', async () => {
    const bad = deps([], {});
    expect(await runCli(['--from', 'yesterday'], bad.d)).toBe(2);
    expect(bad.err[0]).toContain('Usage');

    const good = deps([], { SAFETY_TEXT_KEY: `v1:${K1}` });
    expect(await runCli(['--check-key'], good.d)).toBe(0);
    expect(good.out[0]).toContain('well formed');
    expect(good.out[0]).not.toContain(K1);

    const none = deps([], {});
    expect(await runCli(['--check-key'], none.d)).toBe(1);
  });
});
