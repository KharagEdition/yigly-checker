import type {
  FeedbackItem,
  HealthDeduction,
  IpLocation,
  Plan,
  Platform,
  RevealedText,
  RiskFlag,
  TimelineItem,
  UserDetail,
  UserHit,
  UserTimeline,
} from "../../../../shared/analytics-contract";
import { ApiError } from "../client";
import { hashString, seededRandom } from "./random";

/**
 * Made-up people for the Users screen. Emails are on example.com and IPs come from the documentation
 * ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24), so nothing here is a real person or host.
 */

const FIRST = ["Tenzin", "Pema", "Dolma", "Karma", "Sonam", "Lhamo", "Norbu", "Yangchen", "Dawa", "Kalsang", "Jamyang", "Dechen"];
const LAST = ["Sample", "Example", "Demo", "Test"];
const PLATFORMS: Platform[] = ["web", "android", "ios", "desktop", "extension"];
const COUNTRIES = ["IN", "NP", "US", "CA", "CH", "BT", "AU"];
const CITIES: Record<string, [string, string]> = {
  IN: ["Himachal Pradesh", "Dharamshala"],
  NP: ["Bagmati", "Kathmandu"],
  US: ["New York", "New York"],
  CA: ["Ontario", "Toronto"],
  CH: ["Zurich", "Zurich"],
  BT: ["Thimphu", "Thimphu"],
  AU: ["New South Wales", "Sydney"],
};
const IP_PREFIX = ["192.0.2.", "198.51.100.", "203.0.113."];
const N = 36;
const DAY = 86_400_000;

interface Person {
  uid: string;
  email: string;
  displayName: string;
  plan: Plan;
  country: string;
  ipCountry: string;
  platform: Platform;
  createdAt: Date;
  lastSeenAt: Date;
  rnd: () => number;
  risky: boolean;
}

function person(i: number, now: Date): Person {
  const rnd = seededRandom(1000 + i);
  const first = FIRST[i % FIRST.length]!;
  const last = LAST[Math.floor(i / FIRST.length) % LAST.length]!;
  const country = COUNTRIES[Math.floor(rnd() * COUNTRIES.length)]!;
  // A few say one country and connect from another (VPN, travel, or not telling the truth).
  const ipCountry = rnd() < 0.2 ? COUNTRIES[Math.floor(rnd() * COUNTRIES.length)]! : country;
  const created = new Date(now.getTime() - Math.floor(5 + rnd() * 120) * DAY);
  const last7 = rnd() < 0.7;
  return {
    uid: `sample-${String(i + 1).padStart(3, "0")}`,
    email: `${first.toLowerCase()}.${last.toLowerCase()}${i + 1}@example.com`,
    displayName: `${first} ${last}`,
    plan: rnd() < 0.15 ? "premium" : "free",
    country,
    ipCountry,
    platform: PLATFORMS[Math.floor(rnd() * PLATFORMS.length)]!,
    createdAt: created,
    lastSeenAt: new Date(now.getTime() - (last7 ? rnd() * 5 : 8 + rnd() * 20) * DAY),
    rnd,
    risky: i % 9 === 4,
  };
}

function people(now: Date): Person[] {
  return Array.from({ length: N }, (_, i) => person(i, now));
}

function flags(p: Person, now: Date): RiskFlag[] {
  if (!p.risky) return [];
  const iso = (d: number) => new Date(now.getTime() - d * DAY).toISOString();
  return [
    { rule: "too_fast", label: "Checks faster than typing", detail: "41 checks in 3 minutes; 2,900 characters a second between checks.", firstSeen: iso(3), lastSeen: iso(0.2) },
    { rule: "many_accounts_ip", label: "Many accounts on one IP", detail: "6 accounts signed up from 203.0.113.77 in 2 days.", firstSeen: iso(2), lastSeen: iso(1) },
  ];
}

export function sampleUsers(now: Date, q: string): UserHit[] {
  const needle = q.trim().toLowerCase();
  const all = people(now)
    .filter((p) => !needle || p.email.includes(needle) || p.uid.includes(needle) || p.displayName.toLowerCase().includes(needle))
    .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
  return all.slice(0, 50).map((p) => ({
    uid: p.uid,
    email: p.email,
    displayName: p.displayName,
    plan: p.plan,
    createdAt: p.createdAt.toISOString(),
    lastSeenAt: p.lastSeenAt.toISOString(),
    country: p.ipCountry,
    riskFlags: flags(p, now).length,
  }));
}

function find(now: Date, uid: string): Person {
  const p = people(now).find((x) => x.uid === uid);
  if (!p) throw new ApiError(404, "NOT_FOUND", "No user with that id.");
  return p;
}

export function sampleUser(now: Date, uid: string): UserDetail {
  const p = find(now, uid);
  const rnd = seededRandom(hashString(uid));
  const last7 = Math.round(rnd() * 60);
  const last28 = last7 + Math.round(rnd() * 120);
  const deductions: HealthDeduction[] = [];
  if (now.getTime() - p.lastSeenAt.getTime() > 7 * DAY) {
    const days = Math.round((now.getTime() - p.lastSeenAt.getTime()) / DAY);
    deductions.push({ code: "inactive_days", label: "Not seen lately", points: Math.min(40, days * 2), detail: `No check for ${days} days; this user usually checks every 2 days.` });
  }
  if (last7 * 4 < last28 * 0.6) {
    deductions.push({ code: "checks_down", label: "Fewer checks", points: 20, detail: `${last7} checks this week vs usual ${Math.round(last28 / 4)} a week.` });
  }
  if (p.risky) deductions.push({ code: "errors_seen", label: "Errors seen", points: 10, detail: "Saw 4 errors this week (rate limited)." });
  const score = Math.max(0, 100 - deductions.reduce((a, d) => a + d.points, 0));
  const ip = (n: number) => `${IP_PREFIX[n % IP_PREFIX.length]}${10 + ((hashString(uid) + n * 37) % 200)}`;
  const loc = (c: string, n: number, firstDays: number, lastDays: number, dc = false): IpLocation => ({
    ip: ip(n),
    country: c,
    region: CITIES[c]?.[0] ?? null,
    city: CITIES[c]?.[1] ?? null,
    asnOrg: dc ? "Hetzner Online GmbH (sample)" : "Sample Broadband",
    isDatacenter: dc,
    firstSeen: new Date(now.getTime() - firstDays * DAY).toISOString(),
    lastSeen: new Date(now.getTime() - lastDays * DAY).toISOString(),
    requests: Math.round(20 + rnd() * 400),
  });
  const ipHistory = [loc(p.ipCountry, 0, 30, (now.getTime() - p.lastSeenAt.getTime()) / DAY)];
  if (p.ipCountry !== p.country) ipHistory.push(loc(p.country, 1, 90, 31));
  if (p.risky) ipHistory.unshift(loc("DE", 2, 3, 0.2, true));
  const feedback: FeedbackItem[] =
    rnd() < 0.5
      ? [{ ts: new Date(now.getTime() - 4 * DAY).toISOString(), rating: rnd() < 0.5 ? 2 : 5, reason: rnd() < 0.5 ? "wrong_fix" : "helpful", platform: p.platform }]
      : [];
  return {
    uid: p.uid,
    email: p.email,
    displayName: p.displayName,
    plan: p.plan,
    role: "user",
    createdAt: p.createdAt.toISOString(),
    lastSeenAt: p.lastSeenAt.toISOString(),
    signupPlatform: p.platform,
    profile: {
      ageGroup: ["18-24", "25-34", "35-44", "45-54"][Math.floor(rnd() * 4)]!,
      gender: ["female", "male", null][Math.floor(rnd() * 3)] ?? null,
      country: p.country,
      occupation: ["student", "monk_nun", "teacher", "office"][Math.floor(rnd() * 4)]!,
      tibetanLevel: ["native", "fluent", "learning"][Math.floor(rnd() * 3)]!,
      consent: { analytics: true, marketing: rnd() < 0.4, research: rnd() < 0.5 },
    },
    words: { today: Math.round(rnd() * 800), month: Math.round(2000 + rnd() * 20000), monthLimit: p.plan === "premium" ? null : 25000 },
    checks: { last7, last28 },
    health: { score, deductions },
    ipHistory,
    riskFlags: flags(p, now),
    feedback,
  };
}

const EVENTS: [TimelineItem["kind"], string][] = [
  ["event", "app_opened"],
  ["check", "grammar"],
  ["event", "suggestion_shown"],
  ["event", "suggestion_accepted"],
  ["event", "suggestion_rejected"],
  ["check", "tone"],
  ["event", "keyboard_opened"],
  ["check", "translation"],
];

const PAGE = 25;

/** Newest first, 25 a page. The sample cursor is just the next index; real cursors are the server's business. */
export function sampleTimeline(now: Date, uid: string, cursor: string | null): UserTimeline {
  const p = find(now, uid);
  const rnd = seededRandom(hashString(uid + ":timeline"));
  const items: TimelineItem[] = [];
  let t = p.lastSeenAt.getTime();
  for (let i = 0; i < 120 && t > p.createdAt.getTime(); i++) {
    const [kind, name] = EVENTS[Math.floor(rnd() * EVENTS.length)]!;
    const isCheck = kind === "check";
    items.push({
      ts: new Date(t).toISOString(),
      kind,
      name,
      platform: p.platform,
      props: isCheck
        ? { language: rnd() < 0.6 ? "bo" : "en", words: Math.round(10 + rnd() * 300), fixes: Math.round(rnd() * 6), engine: "ai" }
        : name.startsWith("suggestion_")
          ? { source: rnd() < 0.5 ? "rules" : "ai", rule_id: rnd() < 0.5 ? "bo.particle.gi" : null }
          : {},
      requestId: isCheck ? `req-${uid}-${i}` : undefined,
      ipCountry: p.ipCountry,
    });
    t -= (5 + rnd() * 600) * 60_000;
  }
  items.push({ ts: p.createdAt.toISOString(), kind: "signin", name: "user_signed_up", platform: p.platform, props: { provider: "google" }, ipCountry: p.ipCountry });
  const start = cursor ? Number(cursor.replace(/^i/, "")) : 0;
  if (!Number.isInteger(start) || start < 0) throw new ApiError(400, "BAD_CURSOR", "Bad timeline cursor.");
  const page = items.slice(start, start + PAGE);
  const more = start + PAGE < items.length;
  return { items: page, nextCursor: more ? `i${start + PAGE}` : null };
}

/** Made-up text for the reveal flow. The real one is decrypted by the backend and logged. */
export function sampleReveal(now: Date, uid: string, requestId: string, reason: string): RevealedText {
  find(now, uid);
  if (reason.trim().length < 10) throw new ApiError(400, "REASON_REQUIRED", "Give a reason of at least 10 characters.");
  const bo = hashString(requestId) % 2 === 0;
  const input = bo ? "ང་ཚོས་བོད་ཡིག་སློབ་གི་ཡོད།" : "She dont like the new update, its to slow.";
  const fixes = bo
    ? [{ start: 14, end: 18, replacement: "སློབ་སྦྱོང་བྱེད", source: "ai" as const }]
    : [
        { start: 4, end: 8, replacement: "doesn't", source: "rules" as const, ruleId: "en.agreement" },
        { start: 30, end: 33, replacement: "it's", source: "ai" as const },
        { start: 34, end: 36, replacement: "too", source: "rules" as const, ruleId: "en.to_too" },
      ];
  return { requestId, ts: new Date(now.getTime() - DAY).toISOString(), input, output: null, fixes, accessLogId: `sample-log-${hashString(requestId + reason)}` };
}
