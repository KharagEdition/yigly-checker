import { useMemo } from "react";
import { useOverview } from "../api/hooks";
import { AttentionList } from "../components/AttentionList";
import { KpiRow } from "../components/KpiRow";
import { LineChart } from "../components/LineChart";
import { ErrorBox, Freshness, Section, Skeleton } from "../components/Section";
import { formatCount, formatDay } from "../lib/format";

export function Overview() {
  const q = useOverview();
  const checks = q.data?.data.kpis.find((k) => k.id === "checks");
  const chart = useMemo(
    () => (checks ? { labels: checks.daily.map((d) => formatDay(d.day)), values: checks.daily.map((d) => d.value) } : null),
    [checks],
  );
  return (
    <div className="page">
      <div className="page-head">
        <h1>Overview</h1>
        <p className="muted">Last 7 days against the 7 before.</p>
        <Freshness meta={q.data?.meta} />
      </div>
      {q.error ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <div className="kpis">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} h={118} />
          ))}
        </div>
      ) : (
        q.data && <KpiRow kpis={q.data.data.kpis} />
      )}
      <Section id="attention" title="Needs attention" subtitle="Biggest changes against their usual level" loading={q.isLoading} error={q.error}>
        {q.data && <AttentionList items={q.data.data.attention} />}
      </Section>
      <Section id="checks" title="Checks per day" subtitle="All apps" loading={q.isLoading} error={q.error}>
        {chart && <LineChart label="Checks" labels={chart.labels} values={chart.values} format={formatCount} />}
      </Section>
    </div>
  );
}
