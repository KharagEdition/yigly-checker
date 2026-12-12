import type { AfterSlow, AnswerOutcome, NextAction, Speed, SpeedDim, SpeedGroup, SpeedStats } from "../../../../shared/analytics-contract";
import { hashString, lastDays, seededRandom } from "./random";

/** Made-up speed and after-slow numbers (same rules as the other sample files: deterministic, no people). */

const KEYS: Record<Exclude<SpeedDim, "all">, [string, number, number, string | null][]> = {
  // key, share of requests, speed factor (1 = average), provider
  task: [["grammar", 0.46, 1, null], ["tone", 0.14, 1.1, null], ["translation", 0.12, 1.5, null], ["try_grammar", 0.12, 0.9, null], ["humanize", 0.09, 1.3, null], ["reply", 0.07, 1.2, null]],
  language: [["en", 0.58, 0.8, null], ["bo", 0.38, 1.5, null], ["unknown", 0.04, 1, null]],
  length: [["short", 0.52, 0.7, null], ["medium", 0.31, 1, null], ["long", 0.13, 1.6, null], ["xlong", 0.04, 2.6, null]],
  client: [["android", 0.47, 1.05, null], ["browser", 0.38, 0.95, null], ["ios", 0.1, 1, null], ["desktop", 0.05, 0.9, null]],
  model: [["gemini-2.5-flash", 0.71, 0.9, "google"], ["gpt-4.1-mini", 0.22, 1.25, "openai"], ["deepseek-chat", 0.07, 1.8, "deepseek"]],
  first_model: [["gemini-2.5-flash", 0.84, 1.05, "google"], ["gpt-4.1-mini", 0.16, 1.2, "openai"]],
};

function stats(rnd: () => number, requests: number, factor: number, opts: { chain: boolean; stream: boolean }): SpeedStats {
  const n = Math.max(0, Math.round(requests));
  const p50 = Math.round(1700 * factor * (0.9 + rnd() * 0.2));
  const refused = Math.round(n * 0.02);
  const abandoned = Math.round(n * Math.min(0.2, 0.012 * factor * factor));
  const failed = Math.round(n * 0.015 * factor);
  const answered = n - refused - abandoned - (failed - Math.round(failed * 0.6));
  const within = (ms: number) => Math.round(answered * Math.min(0.995, 1 - Math.exp(-ms / (p50 * 1.45))));
  const chain = opts.chain ? Math.round(answered * 0.93) : 0;
  const hedgeFired = Math.round(chain * 0.09 * factor);
  const streamKnown = opts.stream ? n : 0;
  const chunked = opts.stream ? Math.round(n * 0.08 * factor) : 0;
  return {
    requests: n,
    answered,
    failed,
    abandoned,
    refused,
    within1s: within(1000),
    within3s: within(3000),
    within10s: within(10_000),
    p50Ms: n ? p50 : null,
    p90Ms: n ? Math.round(p50 * 2.3) : null,
    p95Ms: n ? Math.round(p50 * 3.1) : null,
    p99Ms: n ? Math.round(p50 * 5.4) : null,
    waitP50Ms: n ? Math.round(p50 * 1.05) : null,
    waitP90Ms: n ? Math.round(p50 * 2.6) : null,
    waitP99Ms: n ? Math.round(p50 * 7) : null,
    aiP50Ms: n ? Math.round(p50 * 0.82) : null,
    aiP95Ms: n ? Math.round(p50 * 2.7) : null,
    firstAttempts: chain,
    firstAttemptP50Ms: chain ? Math.round(p50 * 0.8) : null,
    firstAttemptP95Ms: chain ? Math.round(p50 * 2.9) : null,
    chainRequests: chain,
    hedgeFired,
    hedgeWon: Math.round(hedgeFired * 0.55),
    fellBack: Math.round(chain * 0.02),
    chainFailed: Math.round(chain * 0.006),
    rulesFallback: Math.round(failed * 0.6),
    cacheHits: Math.round(answered * 0.11),
    autoRetries: Math.round(n * 0.01 * factor),
    streamKnown,
    streamed: opts.stream ? Math.round(streamKnown * 0.3) : 0,
    chunked,
    chunks: chunked * 4,
    chunkCacheHits: Math.round(chunked * 4 * 0.18),
    firstChunks: chunked,
    firstChunkP50Ms: chunked ? Math.round(p50 * 0.6) : null,
    firstChunkP95Ms: chunked ? Math.round(p50 * 1.7) : null,
  };
}

/** Hedging appears 20 days ago and streaming 6 days ago, so the sample shows both "no data yet" and data. */
export function sampleSpeed(now: Date, days: number, by: SpeedDim): Speed {
  const rnd = seededRandom(hashString(`speed|${days}|${by}`));
  const dayList = lastDays(days, now);
  const perDay = 1400;
  const total = perDay * days;
  const groups: SpeedGroup[] = [{ dim: "all", key: "*", provider: null, ...stats(rnd, total, 1, { chain: days <= 28, stream: days <= 7 }) }];
  for (const [dim, keys] of Object.entries(KEYS) as [Exclude<SpeedDim, "all">, (typeof KEYS)["task"]][]) {
    for (const [key, share, factor, provider] of keys) groups.push({ dim, key, provider, ...stats(rnd, total * share, factor, { chain: days <= 28, stream: days <= 7 }) });
  }

  const daily: Speed["daily"] = [];
  dayList.forEach((day, i) => {
    const age = dayList.length - 1 - i;
    const opts = { chain: age < 20, stream: age < 6 };
    const weekend = [0, 6].includes(new Date(day + "T00:00:00Z").getUTCDay()) ? 0.8 : 1;
    // A slow spell 9–11 days ago, so the over-time charts have something to show.
    const spell = age >= 9 && age <= 11 ? 1.7 : 1;
    daily.push({ day, dim: "all", key: "*", provider: null, ...stats(rnd, perDay * weekend, spell, opts) });
    if (by !== "all") {
      for (const [key, share, factor, provider] of KEYS[by as Exclude<SpeedDim, "all">] ?? []) {
        daily.push({ day, dim: by, key, provider, ...stats(rnd, perDay * weekend * share, factor * spell, opts) });
      }
    }
  });

  const hourly: Speed["hourly"] = [];
  for (let hour = 0; hour < 24; hour++) {
    // Busy around 03–09 UTC (morning to afternoon in India and Nepal), slower at the US evening peak for one provider.
    const busy = hour >= 3 && hour <= 9 ? 1.6 : hour >= 14 && hour <= 18 ? 0.9 : 0.5;
    hourly.push({ hour, dim: "all", key: "*", provider: null, ...stats(rnd, (total / 24) * busy, 0.9 + busy * 0.15, { chain: true, stream: false }) });
    for (const [key, share, factor, provider] of KEYS.model) {
      const peak = key === "gpt-4.1-mini" && hour >= 14 && hour <= 18 ? 1.8 : 1;
      hourly.push({ hour, dim: "model", key, provider, ...stats(rnd, (total / 24) * busy * share, factor * peak, { chain: true, stream: false }) });
    }
  }

  const weekHour: Speed["weekHour"] = [];
  for (let dow = 1; dow <= 7; dow++) {
    for (let hour = 0; hour < 24; hour++) {
      const busy = hour >= 3 && hour <= 9 ? 1.6 : 0.5;
      const weekend = dow === 1 || dow === 7 ? 0.7 : 1;
      const requests = Math.round((total / 168) * busy * weekend);
      const p50 = Math.round(1500 * (0.85 + busy * 0.2) * (0.9 + rnd() * 0.2));
      weekHour.push({ dow, hour, requests, p50Ms: p50, p95Ms: Math.round(p50 * 3), abandoned: Math.round(requests * 0.012 * busy) });
    }
  }
  return { by, daily, groups, hourly, weekHour };
}

const OUTCOME_MIX: [AnswerOutcome, number, Record<NextAction, number>][] = [
  ["fast", 0.78, { app_retry: 0, rerun: 0.18, other_task: 0.12, kept_using: 0.48, left: 0.22 }],
  ["slow", 0.14, { app_retry: 0, rerun: 0.21, other_task: 0.1, kept_using: 0.4, left: 0.29 }],
  ["very_slow", 0.03, { app_retry: 0.05, rerun: 0.27, other_task: 0.06, kept_using: 0.27, left: 0.35 }],
  ["failed", 0.02, { app_retry: 0.3, rerun: 0.22, other_task: 0.05, kept_using: 0.15, left: 0.28 }],
  ["abandoned", 0.03, { app_retry: 0.38, rerun: 0.14, other_task: 0.04, kept_using: 0.12, left: 0.32 }],
];

export function sampleAfterSlow(days: number): AfterSlow {
  const rnd = seededRandom(hashString(`after|${days}`));
  const totalAnswers = 900 * days;
  const next: AfterSlow["next"] = [];
  const keys: ["all" | "task" | "client", string, number][] = [
    ["all", "*", 1],
    ...KEYS.task.map(([k, s]) => ["task", k, s] as ["task", string, number]),
    ...KEYS.client.map(([k, s]) => ["client", k, s] as ["client", string, number]),
  ];
  for (const [dim, key, share] of keys) {
    for (const [outcome, outShare, actions] of OUTCOME_MIX) {
      for (const [action, actShare] of Object.entries(actions) as [NextAction, number][]) {
        const answers = Math.round(totalAnswers * share * outShare * actShare * (0.9 + rnd() * 0.2));
        if (answers > 0) next.push({ dim, key, outcome, action, answers, users: Math.max(1, Math.round(answers / 6)) });
      }
    }
  }
  const comeBack: AfterSlow["comeBack"] =
    days === 7
      ? []
      : [
          { bucket: "none", users: 310, returned: 221, answers: 4100 },
          { bucket: "some", users: 420, returned: 307, answers: 9800 },
          { bucket: "many", users: 96, returned: 52, answers: 1700 },
          { bucket: "most", users: 14, returned: 4, answers: 90 },
        ];
  return {
    thresholds: { slowMs: 3000, verySlowMs: 10_000, retryWindowS: 60, sessionGapS: 1800, returnDays: 7 },
    next,
    comeBack,
  };
}
