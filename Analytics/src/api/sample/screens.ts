import type {
  AtRiskUser,
  BotFlag,
  Bots,
  Errors,
  HealthList,
  LatencyRow,
  Payments,
  Retention,
  RulesVsAi,
  SegmentFilters,
  Usage,
  VisitChannel,
  VisitCounts,
  VisitSources,
  WhoWhere,
} from "../../../../shared/analytics-contract";
import { hashString, lastDays, mondayOf, seededRandom } from "./random";

/** Made-up numbers for the remaining screens (plan §10 step 15). Same rules as the other sample files. */

const DAY = 86_400_000;

export function sampleRetention(now: Date, f: SegmentFilters): Retention {
  const rnd = seededRandom(hashString(`ret|${f.platform ?? ""}|${f.country ?? ""}|${f.source ?? ""}`));
  const narrowing = [f.platform, f.country, f.source].filter(Boolean).length;
  const cohorts = [];
  for (let i = 12; i >= 1; i--) {
    const week = mondayOf(new Date(now.getTime() - i * 7 * DAY));
    const size = Math.round((90 + rnd() * 60) / Math.pow(3, narrowing)) + 3;
    // A cohort that signed up i weeks ago has i - 1 complete weeks after its sign-up week.
    const active: number[] = [];
    let share = 0.62 + rnd() * 0.1;
    for (let w = 0; w < Math.min(12, i - 1); w++) {
      active.push(Math.round(size * share));
      share *= 0.86 + rnd() * 0.06;
    }
    cohorts.push({ week, size, active });
  }
  return { cohorts };
}

export function sampleHealth(now: Date): HealthList {
  const rnd = seededRandom(77);
  const users: AtRiskUser[] = Array.from({ length: 8 }, (_, i) => {
    const baseline = Math.round(8 + rnd() * 30);
    const thisWeek = Math.round(baseline * rnd() * 0.4);
    const inactive = Math.round(3 + rnd() * 14);
    const deductions = [
      { code: "checks_down", label: "Fewer checks", points: 25, detail: `${thisWeek} checks this week vs usual ${baseline} (own 4-week average).` },
      { code: "inactive_days", label: "Not seen lately", points: Math.min(30, inactive * 2), detail: `Last check ${inactive} days ago.` },
    ];
    if (i % 3 === 0) deductions.push({ code: "bad_feedback", label: "Bad feedback", points: 15, detail: "Rated 1/5: wrong fix (Tibetan)." });
    if (i % 4 === 1) deductions.push({ code: "near_word_limit", label: "Near the word limit", points: 10, detail: "Used 92% of the month's words by day 20." });
    if (i % 5 === 2) deductions.push({ code: "errors_seen", label: "Errors seen", points: 10, detail: "Saw 6 errors this week (AI timeouts)." });
    const score = Math.max(0, 100 - deductions.reduce((a, d) => a + d.points, 0));
    return {
      uid: `sample-${String(i * 4 + 2).padStart(3, "0")}`,
      // Aggregate lists carry no emails or names (the analytics tables hold none); the user page does.
      email: null,
      displayName: null,
      plan: i % 3 === 1 ? "premium" : "free",
      score,
      deductions,
      lastCheckAt: new Date(now.getTime() - inactive * DAY).toISOString(),
      checksThisWeek: thisWeek,
      checksBaseline: baseline,
      platform: (["android", "web", "ios", "desktop"] as const)[i % 4]!,
      country: ["IN", "NP", "US", "CH"][i % 4]!,
    };
  });
  return { users: users.sort((a, b) => a.score - b.score) };
}

export function sampleRulesVsAi(language: string | undefined): RulesVsAi {
  const rnd = seededRandom(hashString("rva"));
  const langs = [
    { language: "bo", checks: 4210, both: 3020, rulesOnly: 610, aiOnly: 2380, acceptRules: 0.58, acceptAi: 0.71 },
    { language: "en", checks: 9120, both: 6400, rulesOnly: 380, aiOnly: 5100, acceptRules: 0.74, acceptAi: 0.69 },
  ];
  const boRules = ["bo.particle.gi", "bo.particle.la", "bo.tsheg.double", "bo.spelling.common", "bo.case.agentive", "bo.shad.missing", "bo.verb.tense"];
  const enRules = ["en.agreement", "en.to_too", "en.its_its", "en.double_word", "en.a_an"];
  const mk = (lang: string, ids: string[]) =>
    ids.map((ruleId) => {
      const fired = Math.round(60 + rnd() * 900);
      const both = Math.round(fired * (0.45 + rnd() * 0.5));
      const shown = Math.round(fired * 0.8);
      return { language: lang, ruleId, errorType: ruleId.split(".")[1]!, both, rulesOnly: fired - both, shown, accepted: Math.round(shown * (0.3 + rnd() * 0.55)) };
    });
  const rules = [...mk("bo", boRules), ...mk("en", enRules)].filter((r) => !language || r.language === language);
  const misses = [
    { language: "bo", errorType: "word_choice", aiOnly: 840 },
    { language: "bo", errorType: "honorific", aiOnly: 610 },
    { language: "bo", errorType: "spelling", aiOnly: 520 },
    { language: "bo", errorType: "syntax", aiOnly: 410 },
    { language: "en", errorType: "style", aiOnly: 2900 },
    { language: "en", errorType: "punctuation", aiOnly: 1300 },
    { language: "en", errorType: "grammar", aiOnly: 900 },
  ].filter((m) => !language || m.language === language);
  return { languages: langs.filter((l) => !language || l.language === language), rules, misses };
}

export function sampleWhoWhere(): WhoWhere {
  const rnd = seededRandom(4242);
  const pairs: [string | null, string | null, number][] = [
    ["IN", "IN", 820], ["NP", "NP", 410], ["US", "US", 260], ["IN", "US", 41], ["NP", "IN", 37], ["CA", "CA", 120],
    ["CH", "CH", 90], ["BT", "BT", 70], [null, "IN", 160], ["IN", "DE", 12], ["CN", "US", 9], ["AU", "AU", 40],
  ];
  const base: Record<string, number> = { IN: 700, NP: 950, US: 380, CA: 420, CH: 520, BT: 900, AU: 980 };
  const latency: LatencyRow[] = Object.keys(base).map((country) => ({
    country,
    requests: Math.round(500 + rnd() * 9000),
    p50ByHour: Array.from({ length: 24 }, (_, h) => {
      if (["BT", "AU"].includes(country) && (h < 1 || h > 20)) return null;
      // Busy hours in South Asia (UTC 12–17) slow everyone down on the one US server.
      const busy = h >= 12 && h <= 17 ? 1.9 : 1;
      return Math.round(base[country]! * busy * (0.85 + rnd() * 0.3));
    }),
  }));
  return {
    statedVsIp: pairs.map(([stated, ip, users]) => ({ stated, ip, users })),
    demographics: [
      { dimension: "age_group", buckets: [{ label: "under 18", users: 140 }, { label: "18–24", users: 620 }, { label: "25–34", users: 540 }, { label: "35–44", users: 310 }, { label: "45+", users: 190 }, { label: "not said", users: 420 }] },
      { dimension: "gender", buckets: [{ label: "female", users: 880 }, { label: "male", users: 910 }, { label: "other", users: 20 }, { label: "not said", users: 410 }] },
      { dimension: "occupation", buckets: [{ label: "student", users: 760 }, { label: "monk / nun", users: 330 }, { label: "teacher", users: 210 }, { label: "office", users: 290 }, { label: "other", users: 300 }] },
      { dimension: "tibetan_level", buckets: [{ label: "native", users: 980 }, { label: "fluent", users: 420 }, { label: "learning", users: 520 }] },
    ],
    latency,
  };
}

export function sampleBots(now: Date): Bots {
  const iso = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const flags: BotFlag[] = [
    {
      rule: "many_accounts_ip", label: "Many accounts on one IP", detail: "7 accounts signed up from this IP in 9 minutes; usual is at most 2 a day.",
      firstSeen: iso(6), lastSeen: iso(5.8), score: 85, requests: 1240, accounts: 7, blocked: false,
      subject: { kind: "ip", id: "ip_9f3c21d0a7", label: "IP 9f3c21d0a7", country: "DE", asnOrg: "Hetzner Online GmbH (sample)", isDatacenter: true },
    },
    {
      rule: "too_fast", label: "Checks faster than typing", detail: "41 checks in 3 minutes; 2,900 characters a second between checks.",
      firstSeen: iso(70), lastSeen: iso(4), score: 70, requests: 3100, accounts: 1, blocked: false,
      subject: { kind: "account", id: "sample-005", label: "sample-005", country: "DE", asnOrg: "Hetzner Online GmbH (sample)", isDatacenter: true },
    },
    {
      rule: "same_text_many_accounts", label: "Same text from many accounts", detail: "One text hash sent by 5 accounts in an hour.",
      firstSeen: iso(30), lastSeen: iso(20), score: 55, requests: 220, accounts: 5, blocked: false,
      subject: { kind: "ip", id: "ip_47b0e6c912", label: "IP 47b0e6c912", country: "US", asnOrg: "Sample Cloud LLC", isDatacenter: true },
    },
    {
      rule: "api_no_app_events", label: "API calls without app use", detail: "380 grammar calls, no app_opened or screen events from this account.",
      firstSeen: iso(120), lastSeen: iso(2), score: 45, requests: 380, accounts: 1, blocked: true,
      subject: { kind: "account", id: "sample-014", label: "sample-014", country: "IN", asnOrg: "Sample Broadband", isDatacenter: false },
    },
    {
      rule: "signup_burst", label: "Sign-up burst", detail: "19 sign-ups from one network in 10 minutes (usual 1–3); maybe a school class.",
      firstSeen: iso(10), lastSeen: iso(9.7), score: 30, requests: 60, accounts: 19, blocked: false,
      subject: { kind: "ip", id: "ip_c08a5e3b44", label: "IP c08a5e3b44", country: "NP", asnOrg: "Sample Telecom", isDatacenter: false },
    },
  ];
  return { flags };
}

export function sampleUsage(now: Date): Usage {
  const rnd = seededRandom(99);
  return {
    daily: lastDays(28, now).map((day, i) => {
      const words = Math.round((52000 + i * 600) * (0.8 + rnd() * 0.4));
      return { day, words, checks: Math.round(words / 42), costUsd: Math.round(words * 0.00007 * 100) / 100 };
    }),
    byPlan: [
      { plan: "free", users: 1780, words: 1_020_000, costUsd: 61.2 },
      { plan: "premium", users: 140, words: 610_000, costUsd: 48.8 },
      { plan: "starter", users: 64, words: 142_000, costUsd: 9.4 },
    ],
    byFeature: [
      { feature: "grammar", words: 1_200_000, requests: 31000 },
      { feature: "tone", words: 210_000, requests: 5200 },
      { feature: "translation", words: 160_000, requests: 3900 },
      { feature: "humanize", words: 70_000, requests: 900 },
      { feature: "quick", words: 30_000, requests: 8800 },
    ],
    byPlatform: [
      { platform: "android", words: 690_000, requests: 21000 },
      { platform: "web", words: 420_000, requests: 9800 },
      { platform: "desktop", words: 310_000, requests: 6100 },
      { platform: "ios", words: 160_000, requests: 4100 },
      { platform: "extension", words: 90_000, requests: 3700 },
    ],
    nearLimit: [
      { uid: "sample-003", email: null, displayName: null, plan: "premium", words: 24_100, limit: 25_000 },
      { uid: "sample-011", email: null, displayName: null, plan: "free", words: 23_400, limit: 25_000 },
      { uid: "sample-020", email: null, displayName: null, plan: "free", words: 22_900, limit: 25_000 },
    ],
  };
}

export function sampleErrors(now: Date): Errors {
  const rnd = seededRandom(5150);
  return {
    daily: lastDays(14, now).map((day, i) => ({
      day,
      client: Math.round(30 + rnd() * 20 + (i === 11 ? 70 : 0)),
      ai: Math.round(5 + rnd() * 10),
      server5xx: Math.round(rnd() * 6),
    })),
    client: [
      { code: "sign_in_failed", screen: "sign_in", platform: "android", appVersion: "1.412", count: 96, users: 41 },
      { code: "network_timeout", screen: "editor", platform: "web", appVersion: null, count: 54, users: 30 },
      { code: "rate_limited", screen: "editor", platform: "desktop", appVersion: "0.9.3", count: 31, users: 6 },
      { code: "keyboard_crash", screen: "keyboard", platform: "ios", appVersion: "1.0.8", count: 12, users: 9 },
    ],
    ai: [
      { provider: "gemini", errorCode: "timeout", count: 61 },
      { provider: "openai", errorCode: "rate_limit", count: 22 },
      { provider: "monlam", errorCode: "5xx", count: 14 },
    ],
    server: [
      { endpoint: "POST /v1/grammar/check", status: 503, count: 18 },
      { endpoint: "POST /v1/events", status: 500, count: 4 },
    ],
  };
}

export function samplePayments(): Payments {
  return {
    status: "not_wired",
    clientEvents: [
      { event: "plan_selected", platform: "android", count: 84 },
      { event: "plan_selected", platform: "web", count: 41 },
      { event: "purchase_started", platform: "android", count: 29 },
      { event: "purchase_started", platform: "web", count: 12 },
      { event: "purchase_failed", platform: "android", count: 9 },
      { event: "purchase_failed", platform: "web", count: 2 },
    ],
  };
}

/** Made-up visits per day by source: search first, as hoped. */
const SAMPLE_SOURCES: [VisitChannel, string, number][] = [
  ["search", "google.com", 46],
  ["direct", "direct", 30],
  ["search", "bing.com", 6],
  ["ai", "chatgpt.com", 5],
  ["social", "facebook.com", 5],
  ["campaign", "newsletter", 4],
  ["referral", "github.com", 2],
  ["ai", "perplexity.ai", 1],
  ["search", "duckduckgo.com", 1],
];
/** Landing pages as a share (%) of the visits. */
const SAMPLE_LANDINGS: [string, number][] = [["/", 40], ["/tools/tibetan-grammar-checker", 25], ["/tools/english-grammar-checker", 15], ["/translate", 12], ["/writing", 8]];

function sampleCounts(visits: number, rnd: () => number, signedIn: number): VisitCounts {
  const freeTry = Math.round(visits * (0.25 + rnd() * 0.2));
  return {
    visits,
    freeTry,
    freeTryLimit: Math.round(freeTry * (0.2 + rnd() * 0.15)),
    signupStarted: Math.round(visits * (0.04 + rnd() * 0.05)),
    signInChosen: Math.round(visits * (0.03 + rnd() * 0.04)),
    signedInAtStart: Math.round(visits * signedIn),
  };
}

function addCounts(xs: VisitCounts[]): VisitCounts {
  const keys = ["visits", "freeTry", "freeTryLimit", "signupStarted", "signInChosen", "signedInAtStart"] as const;
  return Object.fromEntries(keys.map((k) => [k, xs.reduce((s, x) => s + x[k], 0)])) as unknown as VisitCounts;
}

export function sampleVisitSources(now: Date, f: { days?: number; channel?: VisitChannel }): VisitSources {
  const days = f.days ?? 28;
  const rnd = seededRandom(hashString(`visits|${days}`));
  const all = SAMPLE_SOURCES.map(([channel, source, perDay]) => ({ source, channel, ...sampleCounts(perDay * days, rnd, channel === "direct" ? 0.3 : 0.05) }));
  const channels: VisitChannel[] = ["search", "ai", "social", "campaign", "referral", "direct"];
  const byChannel = channels
    .map((channel) => ({ channel, ...addCounts(all.filter((s) => s.channel === channel)) }))
    .sort((a, b) => b.visits - a.visits);
  const sources = all.filter((s) => !f.channel || s.channel === f.channel);
  const totals = addCounts(sources);
  const daily = lastDays(days, now).map((day) => {
    const counts = Object.fromEntries(
      byChannel.map((c) => [c.channel, !f.channel || f.channel === c.channel ? Math.round((c.visits / days) * (0.75 + rnd() * 0.5)) : 0]),
    ) as Record<VisitChannel, number>;
    return { day, visits: Object.values(counts).reduce((a, b) => a + b, 0), byChannel: counts };
  });
  const campaign = !f.channel || f.channel === "campaign";
  return {
    channel: f.channel ?? null,
    byChannel,
    daily,
    sources,
    landings: SAMPLE_LANDINGS.map(([landing, pct]) => ({ landing, ...sampleCounts(Math.round((totals.visits * pct) / 100), rnd, 0.08) })),
    campaigns: campaign
      ? [
          { source: "newsletter", medium: "email", campaign: "dec_launch", ...sampleCounts(3 * days, rnd, 0.05) },
          { source: "newsletter", medium: "email", campaign: null, ...sampleCounts(1 * days, rnd, 0.05) },
        ]
      : [],
    totals,
  };
}
