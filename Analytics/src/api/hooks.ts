import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { AnalyticsResponse, SegmentFilters, SpeedDim } from "../../../shared/analytics-contract";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "./client";
import type { DataProvider, VisitFilters } from "./provider";

/** Never retry auth failures (401/403) or bad requests; retry other failures twice. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

function useKeyBase(): [string, string] {
  const { provider, state } = useAuth();
  // Cache per data source and per signed-in staff member, so nothing leaks across sign-ins.
  const uid = state.phase === "ready" && state.access.kind === "staff" ? state.access.me.uid : "none";
  return [provider.kind, uid];
}

export function useOverview() {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, "overview"], queryFn: () => provider.overview() });
}

export function useFunnel(filters: SegmentFilters) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({
    queryKey: [...base, "funnel", filters.platform ?? "", filters.country ?? "", filters.source ?? "", filters.week ?? "", filters.days ?? ""],
    queryFn: () => provider.funnel(filters),
    placeholderData: (prev) => prev,
  });
}

export function useUsers(q: string) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, "users", q], queryFn: () => provider.users(q), placeholderData: (prev) => prev });
}

export function useUser(uid: string) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, "user", uid], queryFn: () => provider.user(uid), enabled: !!uid });
}

/** Timeline pages, newest first; `fetchNextPage` loads older items. */
export function useTimeline(uid: string) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useInfiniteQuery({
    queryKey: [...base, "timeline", uid],
    queryFn: ({ pageParam }) => provider.userTimeline(uid, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.data.nextCursor,
    enabled: !!uid,
  });
}

/**
 * The last user search, kept in the query cache (per staff member, dropped on sign-out) instead of
 * the URL: queries are often emails and URLs end up in browser history.
 */
export function useSearchMemory(): [string, (q: string) => void] {
  const qc = useQueryClient();
  const [kind, uid] = useKeyBase();
  const [q, setLocal] = useState(() => qc.getQueryData<string>([kind, uid, "ui", "users-q"]) ?? "");
  const set = useCallback(
    (v: string) => {
      qc.setQueryData([kind, uid, "ui", "users-q"], v);
      setLocal(v);
    },
    [qc, kind, uid],
  );
  return [q, set];
}

function useSimple<T>(name: string, fetch: (p: DataProvider) => Promise<AnalyticsResponse<T>>) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, name], queryFn: () => fetch(provider) });
}

export const useHealth = () => useSimple("health", (p) => p.health());
export const useWhoWhere = () => useSimple("whoWhere", (p) => p.whoWhere());
export const useBots = () => useSimple("bots", (p) => p.bots());
export const useUsage = () => useSimple("usage", (p) => p.usage());
export const useErrors = () => useSimple("errors", (p) => p.errors());
export const usePayments = () => useSimple("payments", (p) => p.payments());

export function useRetention(filters: SegmentFilters) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({
    queryKey: [...base, "retention", filters.platform ?? "", filters.country ?? "", filters.source ?? ""],
    queryFn: () => provider.retention(filters),
    placeholderData: (prev) => prev,
  });
}

export function useRulesVsAi(language: string | undefined) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, "rulesVsAi", language ?? ""], queryFn: () => provider.rulesVsAi(language), placeholderData: (prev) => prev });
}

export function useVisitSources(filters: VisitFilters) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({
    queryKey: [...base, "visitSources", filters.days ?? "", filters.channel ?? ""],
    queryFn: () => provider.visitSources(filters),
    placeholderData: (prev) => prev,
  });
}

export function useSpeed(days: 7 | 28 | 90, by: SpeedDim) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, "speed", days, by], queryFn: () => provider.speed(days, by), placeholderData: (prev) => prev });
}

export function useAfterSlow(days: 7 | 28 | 90) {
  const { provider } = useAuth();
  const base = useKeyBase();
  return useQuery({ queryKey: [...base, "afterSlow", days], queryFn: () => provider.afterSlow(days), placeholderData: (prev) => prev });
}
