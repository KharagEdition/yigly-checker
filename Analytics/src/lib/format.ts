import type { KpiUnit } from "../../../shared/analytics-contract";

const nf = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function formatCount(n: number): string {
  return Math.abs(n) >= 10_000 ? compact.format(n) : nf.format(n);
}

/** 0..1 → "42%" (one decimal below 10%). */
export function formatRate(r: number): string {
  const pct = r * 100;
  return `${Math.abs(pct) < 10 && pct !== 0 ? pct.toFixed(1) : Math.round(pct)}%`;
}

export function formatUsd(n: number): string {
  return n >= 100 ? `$${nf.format(n)}` : `$${n.toFixed(2)}`;
}

export function formatValue(n: number, unit: KpiUnit): string {
  switch (unit) {
    case "rate":
      return formatRate(n);
    case "usd":
      return formatUsd(n);
    case "ms":
      return n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`;
    default:
      return formatCount(n);
  }
}

export type DeltaTone = "better" | "worse" | "flat" | "none";

export interface Delta {
  /** e.g. "+12%" or "+3.1 pts"; "—" when there is no baseline. */
  text: string;
  direction: "up" | "down" | "flat" | "none";
  tone: DeltaTone;
  /** Screen-reader wording, e.g. "up 12% vs previous 7 days". */
  label: string;
}

/**
 * Change vs baseline. Rates compare in percentage points (a rate going 40% → 44% is "+4 pts", not
 * "+10%"); everything else in percent. Within ±2% (or ±0.5 pts) counts as flat.
 */
export function delta(value: number, baseline: number | null, unit: KpiUnit, baselineLabel: string, higherIsWorse = false): Delta {
  if (baseline === null || !Number.isFinite(baseline)) {
    return { text: "—", direction: "none", tone: "none", label: "no baseline yet" };
  }
  let change: number;
  let text: string;
  let flat: boolean;
  if (unit === "rate") {
    change = (value - baseline) * 100;
    flat = Math.abs(change) < 0.5;
    text = `${change > 0 ? "+" : ""}${change.toFixed(1)} pts`;
  } else if (baseline === 0) {
    if (value === 0) return { text: "0%", direction: "flat", tone: "flat", label: `same as ${baselineLabel}` };
    return { text: "new", direction: "up", tone: higherIsWorse ? "worse" : "better", label: `up from zero vs ${baselineLabel}` };
  } else {
    change = ((value - baseline) / Math.abs(baseline)) * 100;
    flat = Math.abs(change) < 2;
    text = `${change > 0 ? "+" : ""}${Math.round(change)}%`;
  }
  if (flat) return { text, direction: "flat", tone: "flat", label: `about the same as ${baselineLabel}` };
  const direction = change > 0 ? "up" : "down";
  const good = (direction === "up") !== higherIsWorse;
  return {
    text,
    direction,
    tone: good ? "better" : "worse",
    label: `${direction} ${text.replace(/^[+-]/, "")} vs ${baselineLabel}`,
  };
}

/** "5 min ago", "3 h ago", "2 d ago". */
export function formatAgo(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "unknown";
  const min = Math.round(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** "27 Nov" from an ISO day or timestamp (UTC). */
export function formatDay(iso: string): string {
  const d = new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

const regionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

export function countryName(code: string | null | undefined): string {
  if (!code) return "Unknown";
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}
