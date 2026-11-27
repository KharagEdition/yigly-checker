import type { Platform, SegmentFilters } from "../../../shared/analytics-contract";
import { useHealth, useRetention } from "../api/hooks";
import { Heatmap } from "../components/Charts";
import { Section } from "../components/Section";
import { countryName, formatAgo, formatDay, formatRate } from "../lib/format";
import { toHash, type Route } from "../lib/route";
import { averageCurve, RETENTION_WEEKS, retentionMatrix } from "../lib/screens";
import { PLATFORM_LABEL, Select } from "./Funnel";

const PLATFORMS: Platform[] = ["web", "android", "ios", "desktop", "extension"];
const COUNTRIES = ["IN", "NP", "US", "CA", "CH", "BT", "AU"];

export function RetentionScreen({ route, go }: { route: Route; go: (p: Record<string, string | undefined>) => void }) {
  const f: SegmentFilters = { platform: route.params.platform as Platform | undefined, country: route.params.country };
  const r = useRetention(f);
  const h = useHealth();
  const cohorts = r.data?.data.cohorts ?? [];
  const rows = retentionMatrix(cohorts);
  const avg = averageCurve(cohorts);
  const columns = Array.from({ length: RETENTION_WEEKS }, (_, i) => `W${i + 1}`);
  const set = (k: string, v: string) => go({ ...route.params, [k]: v || undefined });

  return (
    <div className="page">
      <div className="page-head">
        <h1>Retention & churn</h1>
        <p className="muted">Weekly sign-up cohorts. Active = at least one check that week.</p>
      </div>
      <div className="filters" role="group" aria-label="Filters">
        <Select label="Platform" value={f.platform} onChange={(v) => set("platform", v)} options={PLATFORMS.map((p) => [p, PLATFORM_LABEL[p]])} />
        <Select label="Country (IP)" value={f.country} onChange={(v) => set("country", v)} options={COUNTRIES.map((c) => [c, countryName(c)])} />
      </div>
      <Section id="cohorts" title="Cohorts" subtitle="Share of each sign-up week still active N weeks later; darker = more"
        meta={r.data?.meta} loading={r.isLoading} error={r.error} onRetry={() => void r.refetch()}>
        {rows.length === 0 ? (
          <p className="empty">No cohorts yet.</p>
        ) : (
          <>
            <Heatmap caption="Retention by sign-up week" columns={columns} format={formatRate}
              rows={[
                { label: "Average", sub: "weighted by size", values: avg },
                ...rows.map((row) => ({ label: `Week of ${formatDay(row.week)}`, sub: `${row.size} people`, values: row.rates })),
              ]} />
            <p className="hint">Each week's average uses only the cohorts old enough to have that week.</p>
          </>
        )}
      </Section>
      <Section id="health" title="At risk" subtitle="Lowest health first. Each point lost says why."
        meta={h.data?.meta} loading={h.isLoading} error={h.error} onRetry={() => void h.refetch()}>
        {h.data && h.data.data.users.length === 0 && <p className="empty">Nobody at risk.</p>}
        <ul className="risk-list">
          {h.data?.data.users.map((u) => (
            <li key={u.uid}>
              <div className="risk-head">
                <span className="score num" aria-label={`Health ${u.score} of 100`}>{u.score}</span>
                <a href={toHash("users", {}, [u.uid])}>{u.displayName ?? u.email ?? u.uid}</a>
                <span className="hint">
                  {u.plan} · {u.platform ?? "?"} · {countryName(u.country)} · last check {u.lastCheckAt ? formatAgo(u.lastCheckAt) : "never"} ·{" "}
                  {u.checksThisWeek} checks this week vs usual {u.checksBaseline}
                </span>
              </div>
              <ul className="reasons">
                {u.deductions.map((d) => (
                  <li key={d.code}>
                    <strong>−{d.points}</strong> {d.label}: <span className="muted">{d.detail}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
