/**
 * The owner's local tool for reading stored texts (`safety.texts`) in bulk: for analytics and for
 * training Yigly's own models. Run on the owner's own computer, never on a server; see
 * docs/privacy/TEXT-ENCRYPTION.md. The command line wrapper is backend/scripts/export-texts.ts.
 *
 *   --check-key   says whether SAFETY_TEXT_KEY (from the environment) is well formed. Never prints it.
 *   export        reads rows for a date range from BigQuery, decrypts them with SAFETY_TEXT_KEY and
 *                 writes one JSON object per line to a new file outside any git repository and
 *                 outside synced folders (OneDrive, Dropbox, Google Drive, iCloud).
 *
 * By default only rows with research_ok = true (adult with research consent at the time) and not
 * under 18 are read: the only rows that may be used for training or improving the rules (plan D4).
 * Every row in the table is already a final text: earlier drafts are never stored (`superseded` is a
 * count of the drafts a row replaced, not a flag), so nothing more needs filtering for that.
 *
 * It prints counts only. The key comes from the environment, never from the command line (shell
 * history), and is never printed; texts are never printed or logged.
 */
import fs from 'fs';
import path from 'path';
import { decryptWithKeys, parseTextKeys, type TextKeys } from './text-crypto-core';

const TEXT_COLUMNS = ['input_enc', 'output_enc', 'rules_enc', 'ai_enc'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATASET = /^[A-Za-z0-9_]{1,1024}$/;
/** GCP project ids, optionally with a legacy domain prefix ("example.com:project"). */
const PROJECT = /^([a-z0-9.-]+:)?[a-z][a-z0-9-]{4,62}$/;
const FEATURE = /^[a-z_]{1,32}$/;
/** Folders that sync to a cloud drive: decrypted text must never land in one. */
const SYNCED = /^(onedrive.*|dropbox.*|google ?drive|my ?drive|googledrive|icloud.*|mobile documents|box|box sync)$/i;

export const USAGE = `Usage (from backend/, with SAFETY_TEXT_KEY set in this shell only):

  npm run texts:check-key
      Checks the format of SAFETY_TEXT_KEY. Prints the key versions, never the key.

  npm run texts:export -- --from YYYY-MM-DD --to YYYY-MM-DD --out <file.jsonl> [options]
      --from, --to          first and last day (UTC, both included)
      --out                 a NEW file outside any git repository and outside synced folders
      --project <id>        Google Cloud project (default: GOOGLE_CLOUD_PROJECT or FIREBASE_PROJECT_ID)
      --dataset <id>        default: safety
      --location <loc>      default: US
      --feature <name>      only one feature (grammar, tone, translation, humanize, content, rules)
      --limit <n>           at most n rows
      --with-uid            include the user id (left out by default; training does not need it)
      --include-non-research
                            also rows WITHOUT research consent and under-18 rows. Safety and abuse
                            work only: never for training, analytics or improving rules.

  Sign in to Google Cloud first: gcloud auth application-default login
  Guide: docs/privacy/TEXT-ENCRYPTION.md`;

export class UsageError extends Error {}

export interface ExportOptions {
  from: string;
  to: string;
  out: string;
  project: string;
  dataset: string;
  location: string;
  researchOnly: boolean;
  feature: string | null;
  limit: number | null;
  withUid: boolean;
}

export type Command = { kind: 'help' } | { kind: 'check-key' } | { kind: 'export'; options: ExportOptions };

function validDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Reads the command line. Throws UsageError with a plain reason. */
export function parseArgs(argv: string[], envVars: NodeJS.ProcessEnv): Command {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) return { kind: 'help' };
  if (argv.includes('--check-key')) {
    if (argv.length !== 1) throw new UsageError('--check-key takes no other options');
    return { kind: 'check-key' };
  }
  const flags = new Set(['--with-uid', '--include-non-research']);
  const valued = new Set(['--from', '--to', '--out', '--project', '--dataset', '--location', '--feature', '--limit']);
  const v = new Map<string, string>();
  const on = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) on.add(a);
    else if (valued.has(a)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw new UsageError(`${a} needs a value`);
      if (v.has(a)) throw new UsageError(`${a} given twice`);
      v.set(a, value);
    } else if (a === '--key' || a.startsWith('--key=')) {
      throw new UsageError('the key is read from SAFETY_TEXT_KEY in the environment, never from the command line');
    } else throw new UsageError(`unknown option ${a}`);
  }
  const from = v.get('--from');
  const to = v.get('--to');
  const out = v.get('--out');
  if (!from || !validDate(from)) throw new UsageError('--from must be a date like 2026-12-01');
  if (!to || !validDate(to)) throw new UsageError('--to must be a date like 2026-12-31');
  if (to < from) throw new UsageError('--to is before --from');
  if (!out) throw new UsageError('--out <file> is required');
  const project = v.get('--project') ?? envVars.GOOGLE_CLOUD_PROJECT ?? envVars.FIREBASE_PROJECT_ID ?? '';
  if (!PROJECT.test(project)) throw new UsageError('--project (or GOOGLE_CLOUD_PROJECT) must be a Google Cloud project id');
  const dataset = v.get('--dataset') ?? 'safety';
  if (!DATASET.test(dataset)) throw new UsageError('--dataset must be a BigQuery dataset id');
  const location = v.get('--location') ?? 'US';
  if (!/^[A-Za-z0-9-]{1,40}$/.test(location)) throw new UsageError('--location must be a BigQuery location like US');
  const feature = v.get('--feature') ?? null;
  if (feature !== null && !FEATURE.test(feature)) throw new UsageError('--feature must be a feature name like grammar');
  let limit: number | null = null;
  if (v.has('--limit')) {
    limit = Number(v.get('--limit'));
    if (!Number.isInteger(limit) || limit < 1) throw new UsageError('--limit must be a whole number above 0');
  }
  return {
    kind: 'export',
    options: {
      from,
      to,
      out,
      project,
      dataset,
      location,
      researchOnly: !on.has('--include-non-research'),
      feature,
      limit,
      withUid: on.has('--with-uid'),
    },
  };
}

/** The SELECT for the options. Values go in as query parameters; ids were checked by parseArgs. */
export function buildQuery(o: ExportOptions): { query: string; params: Record<string, string | number> } {
  const where = ['ts >= TIMESTAMP(@from)', 'ts < TIMESTAMP_ADD(TIMESTAMP(@to), INTERVAL 1 DAY)'];
  const params: Record<string, string | number> = { from: o.from, to: o.to };
  if (o.researchOnly) where.push('research_ok = TRUE', 'under_18 IS NOT TRUE');
  if (o.feature) {
    where.push('feature = @feature');
    params.feature = o.feature;
  }
  let query =
    'SELECT request_id, ts, uid, feature, language, input_enc, output_enc, rules_enc, ai_enc, key_version, research_ok, under_18, superseded' +
    ` FROM \`${o.project}.${o.dataset}.texts\` WHERE ${where.join(' AND ')} ORDER BY ts, request_id`;
  if (o.limit !== null) {
    query += ' LIMIT @limit';
    params.limit = o.limit;
  }
  return { query, params };
}

function realDir(dir: string): string {
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return path.resolve(dir);
  }
}

/**
 * Why the export must not write to this path, or null when it may. Refuses: an existing file, a
 * missing folder, any folder inside a git repository (a `.git` in it or above it), and synced cloud
 * folders.
 */
export function outputProblem(out: string): string | null {
  const abs = path.resolve(out);
  if (fs.existsSync(abs)) return 'the output file already exists; choose a new file name';
  const parent = path.dirname(abs);
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) return 'the output folder does not exist';
  for (const dir of new Set([parent, realDir(parent)])) {
    let d = dir;
    for (;;) {
      if (fs.existsSync(path.join(d, '.git'))) return 'the output folder is inside a git repository; write outside the repo';
      if (SYNCED.test(path.basename(d))) return 'the output folder is synced to a cloud drive; use a local, unsynced folder';
      const up = path.dirname(d);
      if (up === d) break;
      d = up;
    }
  }
  return null;
}

/** A row as BigQuery returns it (`ts` is an object with `value`). */
export type RawTextRow = Record<string, unknown>;

/** What the export needs from BigQuery: a streamed query. The real client's createQueryStream fits. */
export interface TextRowSource {
  createQueryStream(q: { query: string; params: Record<string, string | number>; location: string }): AsyncIterable<RawTextRow>;
}

export interface ExportCounts {
  rows: number;
  written: number;
  /** Rows whose key version is not in SAFETY_TEXT_KEY (an old key was dropped from the list). */
  unknown_key: number;
  /** Rows that would not decrypt: altered, moved, or encrypted with a different key of that version. */
  unreadable: number;
  /** Rows the query should not have returned (research filter), skipped as a second check. */
  skipped: number;
  by_feature: Record<string, number>;
}

function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function tsOf(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && typeof (v as { value?: unknown }).value === 'string') return (v as { value: string }).value;
  return null;
}

/**
 * Reads, decrypts and hands each row to `write` as one JSON line. A row that does not decrypt is
 * counted and left out, never written half-done.
 */
export async function exportTexts(
  source: TextRowSource,
  keys: TextKeys,
  o: ExportOptions,
  write: (line: string) => Promise<void>,
): Promise<ExportCounts> {
  const counts: ExportCounts = { rows: 0, written: 0, unknown_key: 0, unreadable: 0, skipped: 0, by_feature: {} };
  const { query, params } = buildQuery(o);
  for await (const row of source.createQueryStream({ query, params, location: o.location })) {
    counts.rows++;
    if (o.researchOnly && (row.research_ok !== true || row.under_18 === true)) {
      counts.skipped++;
      continue;
    }
    const requestId = str(row.request_id) ?? '';
    const version = str(row.key_version) ?? '';
    if (!keys.all.has(version)) {
      counts.unknown_key++;
      continue;
    }
    const plain: Record<string, string | null> = {};
    try {
      for (const col of TEXT_COLUMNS) {
        plain[col.replace(/_enc$/, '')] = decryptWithKeys(keys, str(row[col]), version, requestId, col);
      }
    } catch {
      counts.unreadable++;
      continue;
    }
    const feature = str(row.feature) ?? 'unknown';
    const out: Record<string, unknown> = {
      request_id: requestId,
      ts: tsOf(row.ts),
      ...(o.withUid ? { uid: str(row.uid) } : {}),
      feature,
      language: str(row.language),
      research_ok: row.research_ok === true,
      under_18: typeof row.under_18 === 'boolean' ? row.under_18 : null,
      superseded: typeof row.superseded === 'number' ? row.superseded : row.superseded == null ? null : Number(row.superseded),
      ...plain,
    };
    await write(`${JSON.stringify(out)}\n`);
    counts.written++;
    counts.by_feature[feature] = (counts.by_feature[feature] ?? 0) + 1;
  }
  return counts;
}

/** Plain-language result of --check-key. Never contains the key. */
export function checkKey(raw: string | undefined): { ok: boolean; message: string } {
  const { keys, problem } = parseTextKeys(raw);
  if (keys) {
    const versions = [...keys.all.keys()];
    return {
      ok: true,
      message: `SAFETY_TEXT_KEY is well formed: new rows use ${keys.current.version}; it can read ${versions.join(', ')}.`,
    };
  }
  const hints: string[] = [];
  const v = (raw ?? '').trim();
  if (/^["']|["']$/.test(v)) hints.push('remove the quotes around the value');
  else if (v && !v.includes(':')) hints.push('the value must start with its version, e.g. "v1:" — keep that prefix when copying');
  return { ok: false, message: `${problem}${hints.length ? ` (hint: ${hints.join('; ')})` : ''}` };
}

export interface CliDeps {
  env: NodeJS.ProcessEnv;
  /** Makes the BigQuery source; only called for an export that passed every check. */
  makeSource: (o: ExportOptions) => TextRowSource;
  out: (line: string) => void;
  err: (line: string) => void;
}

/** The whole command. Returns the exit code: 0 done, 1 failed, 2 wrong usage. */
export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  let cmd: Command;
  try {
    cmd = parseArgs(argv, deps.env);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    deps.err(`export-texts: ${e.message}\n\n${USAGE}`);
    return 2;
  }
  if (cmd.kind === 'help') {
    deps.out(USAGE);
    return 0;
  }
  if (cmd.kind === 'check-key') {
    const r = checkKey(deps.env.SAFETY_TEXT_KEY);
    (r.ok ? deps.out : deps.err)(r.message);
    return r.ok ? 0 : 1;
  }
  const o = cmd.options;
  const { keys } = parseTextKeys(deps.env.SAFETY_TEXT_KEY);
  if (!keys) {
    deps.err(`export-texts: ${checkKey(deps.env.SAFETY_TEXT_KEY).message}`);
    return 1;
  }
  const where = outputProblem(o.out);
  if (where) {
    deps.err(`export-texts: ${where}`);
    return 1;
  }
  const file = path.resolve(o.out);
  // 'wx': fail if the file appeared meanwhile; 0o600: only this user can read it (POSIX).
  const fh = await fs.promises.open(file, 'wx', 0o600);
  let ok = false;
  try {
    const counts = await exportTexts(deps.makeSource(o), keys, o, async (line) => {
      await fh.write(line);
    });
    ok = true;
    deps.out(JSON.stringify(counts));
    if (!o.researchOnly) {
      deps.out('This file includes rows WITHOUT research consent: safety and abuse work only, never training or analytics.');
    }
    deps.out('The file holds users\' decrypted text: keep it off the repo and shared drives, and delete it when done.');
    return 0;
  } catch (e) {
    // The message of a BigQuery or file error, never row content.
    deps.err(`export-texts: failed (${e instanceof Error ? e.message : 'unknown error'}); the partial file was deleted.`);
    return 1;
  } finally {
    await fh.close();
    if (!ok) await fs.promises.rm(file, { force: true });
  }
}
