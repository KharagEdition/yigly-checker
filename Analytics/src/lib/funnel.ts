import type { FunnelStep } from "../../../shared/analytics-contract";

export interface FunnelRow extends FunnelStep {
  /** Share of the first step who got here (0..1). */
  ofStart: number;
  /** Share of the previous step who got here (0..1); 1 for the first step. */
  ofPrevious: number;
  /** People lost since the previous step. */
  lost: number;
  /** True for the step that loses the biggest share of the previous one. */
  biggestDrop: boolean;
}

/**
 * Turns raw step counts into the funnel rows the screen shows. A later step can never show more
 * people than an earlier one (merging anon → user ids can make that happen in raw counts), so counts
 * are capped at the previous step.
 */
export function shapeFunnel(steps: FunnelStep[]): FunnelRow[] {
  const rows: FunnelRow[] = [];
  const start = steps[0]?.users ?? 0;
  let prev = start;
  let worst = -1;
  let worstShare = 2;
  steps.forEach((s, i) => {
    const users = i === 0 ? Math.max(0, s.users) : Math.min(Math.max(0, s.users), prev);
    const ofPrevious = i === 0 ? 1 : prev > 0 ? users / prev : 0;
    if (i > 0 && prev > 0 && ofPrevious < worstShare) {
      worstShare = ofPrevious;
      worst = i;
    }
    rows.push({ ...s, users, ofStart: start > 0 ? users / start : 0, ofPrevious, lost: i === 0 ? 0 : prev - users, biggestDrop: false });
    prev = users;
  });
  const worstRow = rows[worst];
  if (worstRow) worstRow.biggestDrop = true;
  return rows;
}
