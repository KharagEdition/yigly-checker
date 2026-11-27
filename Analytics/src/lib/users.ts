import type { TextFix, TimelineItem, UserDetail } from "../../../shared/analytics-contract";

export const REASON_MIN = 10;
export const REASON_MAX = 500;

/** The reason a staff member gives before reading a user's text (stored in the access log). */
export function validateReason(reason: string): string | null {
  const r = reason.trim();
  if (r.length < REASON_MIN) return `Say why you need to read this text (at least ${REASON_MIN} characters), e.g. "support ticket 1234: user reports wrong fix".`;
  if (r.length > REASON_MAX) return `Keep the reason under ${REASON_MAX} characters.`;
  return null;
}

export type Segment = { kind: "plain"; text: string } | { kind: "fix"; text: string; fix: TextFix };

/**
 * Splits text into plain runs and fixed spans for display. Offsets are UTF-16 code units (JS string
 * indexes). Fixes out of range or overlapping an earlier one are dropped rather than garbling text.
 */
export function segmentText(input: string, fixes: readonly TextFix[]): Segment[] {
  const valid = [...fixes]
    .filter((f) => Number.isInteger(f.start) && Number.isInteger(f.end) && f.start >= 0 && f.end <= input.length && f.start <= f.end)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Segment[] = [];
  let pos = 0;
  for (const f of valid) {
    if (f.start < pos) continue; // overlaps the previous fix
    if (f.start > pos) out.push({ kind: "plain", text: input.slice(pos, f.start) });
    out.push({ kind: "fix", text: input.slice(f.start, f.end), fix: f });
    pos = f.end;
  }
  if (pos < input.length) out.push({ kind: "plain", text: input.slice(pos) });
  return out;
}

/** Timeline items grouped by UTC day, newest day first, keeping item order. */
export function groupByDay(items: readonly TimelineItem[]): { day: string; items: TimelineItem[] }[] {
  const groups: { day: string; items: TimelineItem[] }[] = [];
  for (const it of items) {
    const day = it.ts.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(it);
    else groups.push({ day, items: [it] });
  }
  return groups;
}

/** Short code props as "language bo · words 120 · fixes 3"; nulls left out. */
export function describeProps(props: TimelineItem["props"]): string {
  return Object.entries(props)
    .filter(([, v]) => v !== null && v !== "")
    .map(([k, v]) => `${k.replace(/_/g, " ")} ${String(v)}`)
    .join(" · ");
}

/** Stated country vs where requests come from: the "says India, connects from US" check. */
export function locationNote(u: Pick<UserDetail, "profile" | "ipHistory">): string | null {
  const stated = u.profile.country;
  const recent = [...u.ipHistory].sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen))[0];
  if (!recent?.country) return null;
  if (!stated) return `No stated country; connects from ${recent.country}.`;
  if (stated === recent.country) return null;
  return `Says ${stated}, most recently connects from ${recent.country}${recent.isDatacenter ? " (data-centre network)" : ""}.`;
}
