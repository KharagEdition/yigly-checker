import { useMemo, type ReactNode } from "react";
import type { VisitChannel, VisitCounts } from "../../../shared/analytics-contract";
import { useVisitSources } from "../api/hooks";
import { LineChart } from "../components/LineChart";
import { Section } from "../components/Section";
import { formatCount, formatDay, formatRate } from "../lib/format";
import { toHash, type Route } from "../lib/route";
import { CHANNEL_LABEL, channelShare, VISIT_CHANNELS, visitFiltersFromParams, visitRates, visitTrend } from "../lib/visit-sources";
import { Select } from "./Funnel";

interface Props {
  route: Route;
  go: (params: Record<string, string | undefined>) => void;
}

/** A count with its share of the row's visits: "42 · 18%". */
function Step({ n, rate }: { n: number; rate: number | null }) {
  return (
    <>
      {formatCount(n)}
      {rate !== null && n > 0 && <span className="hint"> · {formatRate(rate)}</span>}
    </>
  );
}

const STEP_HEADS = (
  <>
    <th className="r">Visits</th>
    <th className="r" title="Visits that used a free try (free_try_used)">Used free try</th>
    <th className="r" title="Visits that hit the free-try limit (free_try_limit_hit)">Hit free-try limit</th>
    <th className="r" title="Visits that opened sign-up (signup_started)">Started sign-up</th>
    <th className="r" title="Visits that chose Google or email sign-in (sign_in_method_selected)">Chose sign-in</th>
    <th className="r" title="Visits that started already signed in (returning users)">Already signed in</th>
  </>
);

function StepCells({ c }: { c: VisitCounts }) {
  const r = visitRates(c);
  return (
    <>
      <td className="r num">{formatCount(c.visits)}</td>
      <td className="r num"><Step n={c.freeTry} rate={r.freeTry} /></td>
      <td className="r num"><Step n={c.freeTryLimit} rate={r.freeTryLimit} /></td>
      <td className="r num"><Step n={c.signupStarted} rate={r.signupStarted} /></td>
      <td className="r num"><Step n={c.signInChosen} rate={r.signInChosen} /></td>
      <td className="r num"><Step n={c.signedInAtStart} rate={r.signedInAtStart} /></td>
    </>
  );
}

function VisitTable<T extends VisitCounts>({ rows, heads, cells, rowKey, empty }: {
  rows: T[];
  heads: ReactNode;
  cells: (row: T) => ReactNode;
  rowKey: (row: T) => string;
  empty: string;
}) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {heads}
            {STEP_HEADS}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {cells(row)}
              <StepCells c={row} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function VisitSourcesScreen({ route, go }: Props) {
  const filters = visitFiltersFromParams(route.params);
  const q = useVisitSources(filters);
  const d = q.data?.data;
  const trend = useMemo(() => (d ? visitTrend(d) : null), [d]);
  const labels = useMemo(() => trend?.days.map(formatDay) ?? [], [trend]);
  const set = (key: "days" | "channel", value: string) => go({ ...route.params, [key]: value || undefined });
  const channelName = (c: VisitChannel) => CHANNEL_LABEL[c];
  const common = { meta: q.data?.meta, loading: q.isLoading, error: q.error };
  const scope = filters.channel ? ` from ${channelName(filters.channel).toLowerCase()}` : "";

  return (
    <div className="page">
      <div className="page-head">
        <h1>Where visitors come from</h1>
        <p className="muted">
          Website visits (a new session on the first page load) by where they came from, and what those visits did next. Counts of visits, never people
          or text.
        </p>
      </div>

      <div className="filters" role="group" aria-label="Filters">
        {/* 28 days is the empty choice ("Last 28 days"), also when the URL says days=28. */}
        <Select label="Period" value={filters.days && filters.days !== 28 ? String(filters.days) : undefined} onChange={(v) => set("days", v)}
          options={[["7", "Last 7 days"], ["90", "Last 90 days"]]} allLabel="Last 28 days" />
        <Select label="Channel" value={filters.channel} onChange={(v) => set("channel", v)}
          options={VISIT_CHANNELS.map((c) => [c, channelName(c)])} allLabel="All channels" />
      </div>

      <Section id="trend" title={`Visits per day${scope}`}
        subtitle={d ? `${formatCount(d.totals.visits)} visits` : undefined} {...common} onRetry={() => void q.refetch()}>
        {trend && (trend.days.length ? <LineChart label="Visits" labels={labels} values={trend.visits} format={formatCount} /> : <p className="empty">No visits yet.</p>)}
      </Section>

      <Section id="channels" title="By channel" subtitle="All channels, for comparison" {...common}>
        {d && (
          <VisitTable rows={d.byChannel} rowKey={(r) => r.channel} empty="No visits in this period."
            heads={<><th>Channel</th><th className="r">Share</th></>}
            cells={(r) => (
              <>
                <td>
                  <a href={toHash("sources", { ...route.params, channel: r.channel })}>{channelName(r.channel)}</a>
                </td>
                <td className="r num">{formatRate(channelShare(d, r.channel))}</td>
              </>
            )} />
        )}
      </Section>

      <Section id="sources" title={`Top sources${scope}`} subtitle="Referring site, or the utm_source of a campaign link" {...common}>
        {d && (
          <VisitTable rows={d.sources} rowKey={(r) => `${r.channel}:${r.source}`} empty="No sources in this period."
            heads={<><th>Source</th><th>Channel</th></>}
            cells={(r) => (
              <>
                <td className="mono">{r.source}</td>
                <td>{channelName(r.channel)}</td>
              </>
            )} />
        )}
      </Section>

      <Section id="landings" title={`Top landing pages${scope}`} subtitle="The first page of the visit" {...common}>
        {d && (
          <VisitTable rows={d.landings} rowKey={(r) => r.landing} empty="No landing pages in this period."
            heads={<th>Page</th>} cells={(r) => <td className="mono">{r.landing}</td>} />
        )}
      </Section>

      <Section id="campaigns" title="Campaigns" subtitle="Links with utm_source / utm_medium / utm_campaign" {...common}>
        {d && (
          <VisitTable rows={d.campaigns} rowKey={(r) => `${r.source}:${r.medium}:${r.campaign}`}
            empty={filters.channel && filters.channel !== "campaign" ? "Campaigns are their own channel: choose All channels or Campaign links." : "No campaign links in this period."}
            heads={<><th>Source</th><th>Medium</th><th>Campaign</th></>}
            cells={(r) => (
              <>
                <td className="mono">{r.source}</td>
                <td className="mono">{r.medium ?? <span className="muted">—</span>}</td>
                <td className="mono">{r.campaign ?? <span className="muted">—</span>}</td>
              </>
            )} />
        )}
      </Section>

      <p className="hint">
        Whether an anonymous visit later signed in is not shown: the website starts new ids at sign-in, so a visit is never linked to an account (by
        design). "Chose sign-in" (a Google or email sign-in was started) is the closest step; "Already signed in" counts returning users. Sign-ups by
        week are in the Funnel.
      </p>
    </div>
  );
}
