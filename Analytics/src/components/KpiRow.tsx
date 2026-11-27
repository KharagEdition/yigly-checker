import type { Kpi } from "../../../shared/analytics-contract";
import { delta, formatDay, formatValue } from "../lib/format";
import { sparkPath } from "../lib/spark";

function Sparkline({ kpi }: { kpi: Kpi }) {
  const values = kpi.daily.map((d) => d.value);
  const { d, last } = sparkPath(values, 160, 32, 3);
  if (!d) return null;
  const first = kpi.daily[0];
  const end = kpi.daily[kpi.daily.length - 1];
  return (
    <svg className="spark" viewBox="0 0 160 32" preserveAspectRatio="none" role="img"
      aria-label={`${kpi.label} per day${first && end ? `, ${formatDay(first.day)} to ${formatDay(end.day)}` : ""}`}>
      <title>{kpi.daily.map((p) => `${formatDay(p.day)}: ${formatValue(p.value, kpi.unit)}`).join("\n")}</title>
      <path d={d} vectorEffect="non-scaling-stroke" />
      {last && <circle cx={last[0]} cy={last[1]} r={2.5} />}
    </svg>
  );
}

export function KpiTile({ kpi }: { kpi: Kpi }) {
  const dl = delta(kpi.value, kpi.baseline, kpi.unit, kpi.baselineLabel, kpi.higherIsWorse);
  const arrow = dl.direction === "up" ? "↑" : dl.direction === "down" ? "↓" : dl.direction === "flat" ? "→" : "";
  return (
    <div className="kpi">
      <span className="kpi-label">{kpi.label}</span>
      <span className="kpi-value num">{formatValue(kpi.value, kpi.unit)}</span>
      <span className="kpi-delta" data-tone={dl.tone} aria-label={dl.label}>
        <span className="arrow" aria-hidden>{arrow}</span>
        <span className="chg num" aria-hidden>{dl.text}</span>
        <span className="hint" aria-hidden>vs {kpi.baselineLabel}</span>
      </span>
      <Sparkline kpi={kpi} />
    </div>
  );
}

export function KpiRow({ kpis }: { kpis: Kpi[] }) {
  return (
    <div className="kpis">
      {kpis.map((k) => (
        <KpiTile key={k.id} kpi={k} />
      ))}
    </div>
  );
}
