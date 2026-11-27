import {
  ANALYTICS_PATHS as P,
  type AnalyticsResponse,
  type Funnel,
  type Overview,
  type SegmentFilters,
  type StaffMe,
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
  };
}

/** Used in api mode until sign-in has loaded: every call fails, so nothing ever shows sample data by mistake. */
export function pendingProvider(): DataProvider {
  const fail = () => Promise.reject(new Error("Sign-in is still loading."));
  return { kind: "api", me: fail, overview: fail, funnel: fail };
}
