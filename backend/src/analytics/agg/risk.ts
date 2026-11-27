/**
 * Bot and abuse risk flags (plan §6). Each flag names the rule that fired, the value and the
 * threshold, so a person can judge it; blocking stays manual (existing blocklist). Pure,
 * unit-tested; the metrics come from sql/risk-metrics.sql.ts (safety layer, last 24 h).
 */

export const RISK_RULE_IDS = [
  'requests_per_minute',
  'faster_than_typing',
  'accounts_per_ip',
  'datacenter_ip',
  'same_text_many_accounts',
  'api_without_app',
  'signup_burst',
] as const;
export type RiskRuleId = (typeof RISK_RULE_IDS)[number];

export interface RiskMetrics {
  kind: 'ip' | 'account';
  /** ip: the IP's HMAC hash; account: uid. */
  subject: string;
  requests: number;
  /** Highest number of requests in any one minute. */
  maxPerMinute: number;
  /** Highest characters per second between two consecutive checks of this subject. */
  maxCharsPerSecond: number | null;
  /** ip: accounts seen on this IP; account: 1. */
  accounts: number | null;
  isDatacenter: boolean;
  /** Largest number of accounts that sent the same text (by HMAC) as this subject. */
  sameTextAccounts: number | null;
  /** account: API requests but none from an app (no platform, no app version). */
  apiWithoutApp: boolean;
  /** ip: sign-ups in the busiest hour. */
  signupsMaxHour: number | null;
  ipCountry: string | null;
  asnOrg: string | null;
  firstSeen: string | null;
  lastSeen: string | null;
}

export interface FiredRule {
  rule: RiskRuleId;
  label: string;
  value: number;
  threshold: number;
  detail: string;
}

export interface ScoredRisk {
  kind: 'ip' | 'account';
  subject: string;
  score: number;
  flags: FiredRule[];
  ipCountry: string | null;
  asnOrg: string | null;
  isDatacenter: boolean;
  requests: number;
  accounts: number;
  firstSeen: string | null;
  lastSeen: string | null;
}

/** Thresholds and points per rule. Typing is ~5–10 chars/s; pasting is normal, so the bar is high. */
export const RISK_RULES: Record<RiskRuleId, { threshold: number; points: number; label: string; unit: string }> = {
  requests_per_minute: { threshold: 30, points: 30, label: 'Too many requests', unit: 'requests in one minute' },
  faster_than_typing: { threshold: 200, points: 15, label: 'Faster than typing', unit: 'characters per second between checks' },
  accounts_per_ip: { threshold: 5, points: 25, label: 'Many accounts on one IP', unit: 'accounts on this IP' },
  datacenter_ip: { threshold: 1, points: 20, label: 'Data-centre network', unit: 'data-centre network' },
  same_text_many_accounts: { threshold: 3, points: 25, label: 'Same text, many accounts', unit: 'accounts sent the same text' },
  api_without_app: { threshold: 1, points: 20, label: 'API without an app', unit: 'API calls without any app' },
  signup_burst: { threshold: 3, points: 30, label: 'Sign-up burst', unit: 'sign-ups in one hour' },
};

/** Subjects with fewer requests than this are not scored on request rules (too little to judge). */
export const MIN_REQUESTS = 5;

export function scoreRisk(m: RiskMetrics): ScoredRisk | null {
  const flags: FiredRule[] = [];
  const check = (rule: RiskRuleId, value: number | null | boolean) => {
    const v = typeof value === 'boolean' ? (value ? 1 : 0) : value;
    const r = RISK_RULES[rule];
    if (v !== null && v >= r.threshold) {
      flags.push({
        rule,
        label: r.label,
        value: v,
        threshold: r.threshold,
        detail: typeof value === 'boolean' ? capitalise(r.unit) : `${v} ${r.unit} (limit ${r.threshold})`,
      });
    }
  };
  if (m.requests >= MIN_REQUESTS) {
    check('requests_per_minute', m.maxPerMinute);
    check('faster_than_typing', m.maxCharsPerSecond === null ? null : Math.round(m.maxCharsPerSecond));
    check('same_text_many_accounts', m.sameTextAccounts);
    if (m.kind === 'account') check('api_without_app', m.apiWithoutApp);
  }
  if (m.kind === 'ip') {
    check('accounts_per_ip', m.accounts);
    check('signup_burst', m.signupsMaxHour);
  }
  // A data-centre IP alone is common (VPNs, offices); it only adds weight to other flags.
  if (flags.length) check('datacenter_ip', m.isDatacenter);
  if (!flags.length) return null;

  return {
    kind: m.kind,
    subject: m.subject,
    score: Math.min(100, flags.reduce((s, f) => s + RISK_RULES[f.rule].points, 0)),
    flags: flags.sort((a, b) => RISK_RULES[b.rule].points - RISK_RULES[a.rule].points),
    ipCountry: m.ipCountry,
    asnOrg: m.asnOrg,
    isDatacenter: m.isDatacenter,
    requests: m.requests,
    accounts: m.kind === 'account' ? 1 : (m.accounts ?? 0),
    firstSeen: m.firstSeen,
    lastSeen: m.lastSeen,
  };
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
