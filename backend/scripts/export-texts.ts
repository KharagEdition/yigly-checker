/**
 * Owner-only, run on your own computer: decrypt stored texts (`safety.texts`) for analytics or for
 * training Yigly's own models. Guide: docs/privacy/TEXT-ENCRYPTION.md. Logic and tests:
 * src/safety/text-export.ts, tests/unit/text-export.test.ts.
 *
 *   npm run texts:check-key
 *   npm run texts:export -- --from 2026-12-01 --to 2026-12-31 --out D:\yigly-private\texts.jsonl
 *
 * Reads SAFETY_TEXT_KEY from the environment. Signs in to BigQuery with your own Google account
 * (gcloud auth application-default login), not the backend's service account. Prints counts only.
 */
import { BigQuery } from '@google-cloud/bigquery';
import { runCli, type RawTextRow } from '../src/safety/text-export';

runCli(process.argv.slice(2), {
  env: process.env,
  makeSource: (o) => {
    const bq = new BigQuery({ projectId: o.project, location: o.location });
    return {
      createQueryStream: (q) => bq.createQueryStream(q) as AsyncIterable<RawTextRow>,
    };
  },
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}).then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(`export-texts: ${e instanceof Error ? e.message : 'unknown error'}`);
    process.exit(1);
  },
);
