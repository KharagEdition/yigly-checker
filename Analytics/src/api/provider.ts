import {
  ANALYTICS_PATHS as P,
  type AnalyticsResponse,
  type Funnel,
  type Overview,
  type RevealedText,
  type SegmentFilters,
  type StaffMe,
  type UserDetail,
  type UserSearch,
  type UserTimeline,
} from "../../../shared/analytics-contract";
import type { ApiClient } from "./client";

/**
 * Everything the screens can ask for. Two implementations follow the same contract: the real API
 * and the built-in sample data, so a screen never knows which one it talks to.
 */
export interface DataProvider {
  readonly kind: "api" | "sample";
  me(): Promise<AnalyticsResponse<StaffMe>>;
  overview(): Promise<AnalyticsResponse<Overview>>;
  funnel(filters: SegmentFilters): Promise<AnalyticsResponse<Funnel>>;
  /** Search by email, uid or name (server decides matching); empty query = most recently active. */
  users(q: string): Promise<AnalyticsResponse<UserSearch>>;
  user(uid: string): Promise<AnalyticsResponse<UserDetail>>;
  /** `cursor` = the previous page's opaque `nextCursor`, null for the newest page. */
  userTimeline(uid: string, cursor: string | null): Promise<AnalyticsResponse<UserTimeline>>;
  /** Owner/admin only; the server writes the reason to the access log before answering. */
  revealText(uid: string, requestId: string, reason: string): Promise<AnalyticsResponse<RevealedText>>;
}

/** Only the filter keys the contract knows go on the wire (the API refuses unknown ones with 422). */
export function filterQuery(f: SegmentFilters): Record<string, string | undefined> {
  return { platform: f.platform, country: f.country, source: f.source, week: f.week, days: f.days ? String(f.days) : undefined };
}

export function apiProvider(client: ApiClient): DataProvider {
  return {
    kind: "api",
    me: () => client.get<StaffMe>(P.me),
    overview: () => client.get<Overview>(P.overview),
    funnel: (f) => client.get<Funnel>(P.funnel, {}, filterQuery(f)),
    // POST body, not ?q=: the query is often an email and URLs end up in router logs.
    users: (q) => client.post<UserSearch>(P.usersSearch, {}, { q }),
    user: (uid) => client.get<UserDetail>(P.user, { uid }),
    userTimeline: (uid, cursor) => client.get<UserTimeline>(P.userTimeline, { uid }, { cursor }),
    revealText: (uid, requestId, reason) => client.post<RevealedText>(P.revealText, { uid, requestId }, { reason }),
  };
}

/** Used in api mode until sign-in has loaded: every call fails, so nothing ever shows sample data by mistake. */
export function pendingProvider(): DataProvider {
  const fail = () => Promise.reject(new Error("Sign-in is still loading."));
  return { kind: "api", me: fail, overview: fail, funnel: fail, users: fail, user: fail, userTimeline: fail, revealText: fail };
}
