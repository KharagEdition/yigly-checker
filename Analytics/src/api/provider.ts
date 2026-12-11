import {
  ANALYTICS_PATHS as P,
  type AnalyticsResponse,
  type Bots,
  type Errors,
  type Funnel,
  type HealthList,
  type Payments,
  type Retention,
  type RulesVsAi,
  type Usage,
  type WhoWhere,
  type Overview,
  type AfterSlow,
  type Speed,
  type SpeedDim,
  type RevealedText,
  type SegmentFilters,
  type StaffMe,
  type UserDetail,
  type UserSearch,
  type UserTimeline,
  type VisitChannel,
  type VisitSources,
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
  retention(filters: SegmentFilters): Promise<AnalyticsResponse<Retention>>;
  health(): Promise<AnalyticsResponse<HealthList>>;
  rulesVsAi(language: string | undefined): Promise<AnalyticsResponse<RulesVsAi>>;
  whoWhere(): Promise<AnalyticsResponse<WhoWhere>>;
  bots(): Promise<AnalyticsResponse<Bots>>;
  usage(): Promise<AnalyticsResponse<Usage>>;
  errors(): Promise<AnalyticsResponse<Errors>>;
  payments(): Promise<AnalyticsResponse<Payments>>;
  visitSources(filters: VisitFilters): Promise<AnalyticsResponse<VisitSources>>;
  /** `by` = breakdown of the daily series. */
  speed(days: 7 | 28 | 90, by: SpeedDim): Promise<AnalyticsResponse<Speed>>;
  afterSlow(days: 7 | 28 | 90): Promise<AnalyticsResponse<AfterSlow>>;
}

/** Filters of the "Where visitors come from" screen. Missing = the server default (28 days, all channels). */
export interface VisitFilters {
  days?: 7 | 28 | 90;
  channel?: VisitChannel;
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
    retention: (f) => client.get<Retention>(P.retention, {}, filterQuery(f)),
    health: () => client.get<HealthList>(P.health),
    rulesVsAi: (language) => client.get<RulesVsAi>(P.rulesVsAi, {}, { language }),
    whoWhere: () => client.get<WhoWhere>(P.whoWhere),
    bots: () => client.get<Bots>(P.bots),
    usage: () => client.get<Usage>(P.usage),
    errors: () => client.get<Errors>(P.errors),
    payments: () => client.get<Payments>(P.payments),
    visitSources: (f) => client.get<VisitSources>(P.visitSources, {}, { days: f.days ? String(f.days) : undefined, channel: f.channel }),
    speed: (days, by) => client.get<Speed>(P.speed, {}, { days: String(days), by }),
    afterSlow: (days) => client.get<AfterSlow>(P.afterSlow, {}, { days: String(days) }),
  };
}

/** Used in api mode until sign-in has loaded: every call fails, so nothing ever shows sample data by mistake. */
export function pendingProvider(): DataProvider {
  const fail = () => Promise.reject(new Error("Sign-in is still loading."));
  return { kind: "api", me: fail, overview: fail, funnel: fail, users: fail, user: fail, userTimeline: fail, revealText: fail,
    retention: fail, health: fail, rulesVsAi: fail, whoWhere: fail, bots: fail, usage: fail, errors: fail, payments: fail, visitSources: fail,
    speed: fail, afterSlow: fail };
}
