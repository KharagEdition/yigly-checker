import type { AttentionItem } from "../../../shared/analytics-contract";

const RANK = { critical: 0, warn: 1, info: 2 } as const;

/** Most severe first; within a severity, newest first. Does not mutate the input. */
export function sortAttention(items: readonly AttentionItem[]): AttentionItem[] {
  return [...items].sort((a, b) => RANK[a.severity] - RANK[b.severity] || Date.parse(b.since) - Date.parse(a.since));
}
