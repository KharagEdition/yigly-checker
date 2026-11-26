import type { Experiment, Platform, SegmentFilters } from "../../../shared/analytics-contract";
import { useFunnel } from "../api/hooks";
import { Section } from "../components/Section";
import { abVerdict } from "../lib/abtest";
import { countryName, formatCount, formatDay, formatRate } from "../lib/format";
import { shapeFunnel } from "../lib/funnel";
import type { Route } from "../lib/route";

export const PLATFORM_LABEL: Record<Platform, string> = {
  web: "Website",
  android: "Android",
  ios: "iOS",
  desktop: "Windows",
  extension: "Browser extension",
  server: "API only",
};

/** Filters live in the URL so a link reproduces the view. Unknown values are ignored by the server. */
export function filtersFromParams(p: Record<string, string>): SegmentFilters {
  const days = Number(p.days);
  return {
    platform: p.platform as Platform | undefined,
    country: p.country,
    source: p.source,
    week: p.week,
    days: days === 7 || days === 28 || days === 90 ? days : undefined,
  };
}

interface Props {
  route: Route;
  go: (params: Record<string, string | undefined>) => void;
}

export function FunnelScreen({ route, go }: Props) {
  const filters = filtersFromParams(route.params);
  const q = useFunnel(filters);
  const data = q.data?.data;
  const rows = data ? shapeFunnel(data.steps) : [];
  const set = (key: keyof SegmentFilters, value: string) => go({ ...route.params, [key]: value || undefined });
  const opts = data?.options;
  const anyFilter = Object.values(filters).some(Boolean);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Funnel</h1>
        <p className="muted">From first website visit to payment. People, not events; anonymous visits are joined to the account after sign-up.</p>
      </div>

      <div className="filters" role="group" aria-label="Filters">
        <Select label="Platform" value={filters.platform} onChange={(v) => set("platform", v)}
          options={(opts?.platforms ?? []).map((p) => [p, PLATFORM_LABEL[p] ?? p])} />
        <Select label="Country (IP)" value={filters.country} onChange={(v) => set("country", v)}
          options={(opts?.countries ?? []).map((c) => [c, countryName(c)])} />
        <Select label="Source" value={filters.source} onChange={(v) => set("source", v)}
          options={(opts?.sources ?? []).map((s) => [s, s.replace(/_/g, " ")])} />
        <Select label="Period" value={filters.days ? String(filters.days) : undefined} onChange={(v) => set("days", v)}
          options={[["7", "Last 7 days"], ["90", "Last 90 days"]]} allLabel="Last 28 days" />
        <Select label="Sign-up week" value={filters.week} onChange={(v) => set("week", v)}
          options={(opts?.weeks ?? []).map((w) => [w, `Week of ${formatDay(w)}`])} />
        {anyFilter && (
          <button className="btn" onClick={() => go({})}>
            Clear filters
          </button>
        )}
      </div>

      <Section id="funnel" title="Steps" meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {rows.length === 0 || rows[0]?.users === 0 ? (
          <p className="empty">No one in this segment yet.</p>
        ) : (
          <div className="funnel" aria-busy={q.isFetching || undefined}>
            {rows.map((r, i) => (
              <div className="funnel-row" key={r.id}>
                <span>
                  {r.label}
                  {r.biggestDrop && <span className="drop-tag">biggest drop</span>}
                </span>
                <div className="funnel-bar" role="img"
                  aria-label={`${r.label}: ${formatCount(r.users)} people, ${formatRate(r.ofStart)} of visitors`}
                  title={`${formatCount(r.users)} people · ${formatRate(r.ofStart)} of start${i ? ` · ${formatRate(r.ofPrevious)} of previous step, ${formatCount(r.lost)} lost` : ""}`}>
                  <div className="funnel-fill" style={{ width: `${(r.ofStart * 100).toFixed(2)}%` }} />
                </div>
                <span className="funnel-num num">
                  <strong>{formatCount(r.users)}</strong>
                  <span className="muted">{i === 0 ? "start" : `${formatRate(r.ofPrevious)} of previous`}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section id="experiments" title="A/B tests"
        subtitle="Two-proportion test; no winner until both arms have enough people. Decide the run length up front and judge at the end: checking daily and stopping at the first win overstates results."
        meta={q.data?.meta} loading={q.isLoading} error={q.error}>
        {data && data.experiments.length === 0 && <p className="empty">No experiments running.</p>}
        {data?.experiments.map((e) => <ExperimentRow key={e.id} e={e} />)}
      </Section>
    </div>
  );
}

const VERDICT_LABEL = {
  too_early: "Too early",
  no_difference: "No clear difference",
  variant_better: "Variant wins",
  variant_worse: "Variant loses",
} as const;

function ExperimentRow({ e }: { e: Experiment }) {
  const [control, ...variants] = e.variants;
  if (!control) return null;
  return (
    <div className="exp">
      <h3>{e.name}</h3>
      <span className="hint">Goal: {e.goal.replace(/_/g, " ")} · started {formatDay(e.startedAt)}</span>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Variant</th>
              <th className="r">People</th>
              <th className="r">Converted</th>
              <th className="r">Rate</th>
              <th className="r">Change</th>
            </tr>
          </thead>
          <tbody>
            {e.variants.map((v, i) => {
              const verdict = i === 0 ? null : abVerdict(control, v, variants.length);
              return (
                <tr key={v.name}>
                  <td>{v.name}</td>
                  <td className="r num">{formatCount(v.users)}</td>
                  <td className="r num">{formatCount(v.conversions)}</td>
                  <td className="r num">{formatRate(v.users ? v.conversions / v.users : 0)}</td>
                  <td className="r num">{verdict?.lift == null ? "—" : `${verdict.lift > 0 ? "+" : ""}${Math.round(verdict.lift * 100)}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {variants.map((v) => {
        const verdict = abVerdict(control, v, variants.length);
        return (
          <div key={v.name}>
            <span className="verdict" data-kind={verdict.kind}>
              {VERDICT_LABEL[verdict.kind]}
            </span>{" "}
            <span className="muted">{verdict.reason}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Select({ label, value, onChange, options, allLabel = "All" }: {
  label: string;
  value: string | undefined;
  onChange: (v: string) => void;
  options: [string, string][];
  /** Text of the empty choice (the server default). */
  allLabel?: string;
}) {
  return (
    <label>
      {label}
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allLabel}</option>
        {value && !options.some(([v]) => v === value) && <option value={value}>{value}</option>}
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
