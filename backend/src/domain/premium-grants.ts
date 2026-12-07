/**
 * Premium grants — Premium that comes from a store purchase or a reward, kept apart from the
 * user's own `tier` field (which admins and, later, the website set).
 *
 * One plan per account, wherever it was bought (docs/billing/PLAY-BILLING-POLICY.md §4): the
 * effective plan is the higher of the user's own tier and any grant still running. A grant ending
 * (a cancelled Play subscription, a refund) therefore never takes away Premium the user has from
 * somewhere else, and the admin panel's tier keeps working as before.
 *
 * Stored on the user document as `premiumGrants`, a small map:
 *
 *   premiumGrants: {
 *     "play:<first 32 hex of sha256(purchaseToken)>": { source: "play", until: ISO, productId, state, updatedAt },
 *     "referral": { source: "referral", until: ISO, updatedAt }
 *   }
 *
 * Pure module: no database imports.
 */

export const GRANT_SOURCES = ['play', 'referral'] as const;
export type GrantSource = (typeof GRANT_SOURCES)[number];

export interface PremiumGrant {
  source: GrantSource;
  /** ISO time Premium from this grant ends. */
  until: string;
  /** Play: the subscription's product id. */
  productId?: string;
  /** Play: the subscription state Google reported last (SUBSCRIPTION_STATE_…). */
  state?: string;
  updatedAt: string;
}

export type PremiumGrants = Record<string, PremiumGrant>;

/** Grants that ended this long ago are dropped when the map is next written. */
export const GRANT_KEEP_AFTER_END_MS = 30 * 24 * 60 * 60 * 1000;

function time(iso: string | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
}

/** The latest end time among grants still running at `now`, or null when none is. */
export function activeGrantUntil(grants: PremiumGrants | null | undefined, now = new Date()): string | null {
  let best = 0;
  for (const g of Object.values(grants ?? {})) {
    if (!g || !(GRANT_SOURCES as readonly string[]).includes(g.source)) continue;
    const t = time(g.until);
    if (t > now.getTime() && t > best) best = t;
  }
  return best ? new Date(best).toISOString() : null;
}

/** True when some grant gives Premium at `now`. */
export function hasActiveGrant(grants: PremiumGrants | null | undefined, now = new Date()): boolean {
  return activeGrantUntil(grants, now) !== null;
}

/** Returns a copy of `grants` with `key` set (or removed when `grant` is null) and long-ended grants pruned. */
export function withGrant(
  grants: PremiumGrants | null | undefined,
  key: string,
  grant: PremiumGrant | null,
  now = new Date(),
): PremiumGrants {
  const out: PremiumGrants = {};
  for (const [k, g] of Object.entries(grants ?? {})) {
    if (k === key) continue;
    if (time(g?.until) + GRANT_KEEP_AFTER_END_MS < now.getTime()) continue;
    out[k] = g;
  }
  if (grant) out[key] = grant;
  return out;
}

/** Key of a Play purchase's grant. `tokenHash` is the purchase token's sha256 in hex. */
export function playGrantKey(tokenHash: string): string {
  return `play:${tokenHash.slice(0, 32)}`;
}
