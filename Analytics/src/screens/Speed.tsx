import { useMemo } from "react";
import type { AfterSlow, NextAction, ResponseMeta, SpeedDim, SpeedGroup, SpeedStats } from "../../../shared/analytics-contract";
import { useAfterSlow, useSpeed } from "../api/hooks";
import { Heatmap } from "../components/Charts";
import { LineChart } from "../components/LineChart";
import { Section } from "../components/Section";
import { formatCount, formatDay, formatRate, formatValue } from "../lib/format";
import type { Route } from "../lib/route";
import {
  ACTIONS,
  actionLabel,
  BUCKET_LABEL,
  dailyFor,
  dailyKeys,
  DIM_LABEL,
  groupsOf,
  hasAutoRetryData,
  hasHedgeData,
  hasStreamData,
  keyLabel,
  MIN_PEOPLE,
  modelHourGrid,
  nextActionRows,
  nextKeys,
  outcomeLabel,
  overall,
  rate,
  seriesOf,
  SPEED_BREAKDOWNS,
  speedParams,
  waited,
  weekGrid,
  withinShares,
} from "../lib/speed";
import { Select } from "./Funnel";

/**
 * Speed, AI providers, and Waiting & after (Analytics/docs/SPEED-DASHBOARD.md). Codes, counts and
 * timings only: no chart here can carry anyone's text. One series per chart (small multiples, never
 * two scales on one chart), sequential blue for heatmaps, every number also in a table or tooltip.
 */

interface Props {
  route: Route;
  go: (params: Record<string, string | undefined>) => void;
}

const ms = (v: number | null) => (v === null ? "—" : formatValue(v, "ms"));
const pct = (v: number | null) => (v === null ? "—" : formatRate(v));
const msFmt = (v: number) => formatValue(v, "ms");
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));

function PeriodSelect({ days, set }: { days: number; set: (v: string) => void }) {
  return (
    <Select label="Period" value={days === 28 ? undefined : String(days)} onChange={set}
      options={[["7", "Last 7 days"], ["90", "Last 90 days"]]} allLabel="Last 28 days" />
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value num">{value}</span>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

function NoDataYet({ what }: { what: string }) {
  return <p className="empty">No data yet: {what}</p>;
}

// ─── Speed ────────────────────────────────────────────────────────────────────

export function SpeedScreen({ route, go }: Props) {
  const p = speedParams(route.params);
  const q = useSpeed(p.days, p.by);
  const d = q.data?.data;
  const m = q.data?.meta;
  const set = (key: string, value: string) => go({ ...route.params, [key]: value || undefined, ...(key === "by" ? { key: undefined } : {}) });
  const all = d ? overall(d) : null;
  const keys = d ? dailyKeys(d) : [];
  const points = useMemo(() => (d ? dailyFor(d, p.key) : []), [d, p.key]);
  const line = (pick: (s: SpeedStats) => number | null) => seriesOf(points, pick, formatDay);
  const rows = d ? groupsOf(d, p.by) : [];
  const shown = p.key === "*" ? "all requests" : keyLabel(p.by, p.key);
  const loading = q.isLoading;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Speed</h1>
        <p className="muted">
          How fast the server answers AI requests (grammar, tone, translation, …), end to end. Rules-only quick checks are left out. Target: an answer in 1–3 s.
        </p>
      </div>

      <div className="filters" role="group" aria-label="Filters">
        <PeriodSelect days={p.days} set={(v) => set("days", v)} />
        <Select label="Break down by" value={p.by === "task" ? undefined : p.by} onChange={(v) => set("by", v)}
          options={SPEED_BREAKDOWNS.filter((b) => b !== "task").map((b) => [b, DIM_LABEL[b]])} allLabel={DIM_LABEL.task} />
        <Select label="Over time for" value={p.key === "*" ? undefined : p.key} onChange={(v) => set("key", v)}
          options={keys.map((k) => [k, keyLabel(p.by, k)])} allLabel="All requests" />
      </div>

      <Section id="speed-now" title="Over the period" subtitle="All AI requests" meta={m} loading={loading} error={q.error} onRetry={() => void q.refetch()}>
        {d && (!all || all.requests === 0) && <p className="empty">No AI requests in this period.</p>}
        {all && all.requests > 0 && (
          <div className="kpis">
            <Tile label="AI requests" value={formatCount(all.requests)} />
            <Tile label="Median (p50)" value={ms(all.p50Ms)} hint="answered requests" />
            <Tile label="p95" value={ms(all.p95Ms)} hint={`p99 ${ms(all.p99Ms)}`} />
            <Tile label="Within 3 s" value={pct(withinShares(all).le3)} hint={`within 1 s ${pct(withinShares(all).le1)} · 10 s ${pct(withinShares(all).le10)}`} />
            <Tile label="Failed" value={pct(rate(all.failed, waited(all)))} hint="5xx or rules answered for the AI" />
            <Tile label="Gave up (499)" value={pct(rate(all.abandoned, waited(all)))} hint="the app stopped waiting" />
          </div>
        )}
      </Section>

      <h2 className="sr-only">Percentiles over time</h2>
      <div className="grid-2">
        {([["p50", (s: SpeedStats) => s.p50Ms], ["p90", (s: SpeedStats) => s.p90Ms], ["p95", (s: SpeedStats) => s.p95Ms], ["p99", (s: SpeedStats) => s.p99Ms]] as const).map(([name, pick]) => {
          const s = line(pick);
          return (
            <Section key={name} id={`speed-${name}`} title={`${name} per day`} subtitle={`${shown}, answered requests`} loading={loading} error={q.error}>
              {s.values.length ? <LineChart label={`${name} latency`} labels={s.labels} values={s.values} format={msFmt} /> : <p className="empty">No answered requests.</p>}
            </Section>
          );
        })}
      </div>

      <div className="grid-3">
        {([
          ["within3", "Answered within 3 s", (s: SpeedStats) => withinShares(s).le3],
          ["failed", "Failed", (s: SpeedStats) => rate(s.failed, waited(s))],
          ["gaveup", "Gave up waiting (499)", (s: SpeedStats) => rate(s.abandoned, waited(s))],
        ] as const).map(([id, title, pick]) => {
          const s = line(pick);
          return (
            <Section key={id} id={`speed-${id}`} title={`${title} per day`} subtitle={shown} loading={loading} error={q.error}>
              {s.values.length ? <LineChart label={title} labels={s.labels} values={s.values} format={formatRate} /> : <p className="empty">No data.</p>}
            </Section>
          );
        })}
      </div>

      <Section id="speed-table" title={`By ${DIM_LABEL[p.by].toLowerCase()}`} subtitle="Over the period; busiest first" loading={loading} error={q.error}>
        {d && <SpeedTable rows={rows} dim={p.by} />}
      </Section>

      <Section id="speed-week" title="Median latency by day of week and hour (UTC)"
        subtitle="Stronger blue = slower. Hover a cell for its value; empty = no requests then." loading={loading} error={q.error}>
        {d && (d.weekHour.length ? (
          <Heatmap caption="Median latency by day of week and UTC hour" showValues={false} columns={HOURS} rows={weekGrid(d, (c) => c.p50Ms)} format={msFmt} />
        ) : <p className="empty">No data.</p>)}
      </Section>

      <Section id="speed-week-95" title="p95 latency by day of week and hour (UTC)" subtitle="The slow tail: where the worst waits happen" loading={loading} error={q.error}>
        {d && (d.weekHour.length ? (
          <Heatmap caption="p95 latency by day of week and UTC hour" showValues={false} columns={HOURS} rows={weekGrid(d, (c) => c.p95Ms)} format={msFmt} />
        ) : <p className="empty">No data.</p>)}
      </Section>

      <StreamingSection all={all} points={points} meta={m} loading={loading} error={q.error} shown={shown} />
    </div>
  );
}

function SpeedTable({ rows, dim }: { rows: SpeedGroup[]; dim: SpeedDim }) {
  if (!rows.length) return <p className="empty">No data.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{DIM_LABEL[dim]}</th>
            <th className="r">Requests</th>
            <th className="r">p50</th>
            <th className="r">p90</th>
            <th className="r">p95</th>
            <th className="r">p99</th>
            <th className="r">≤ 1 s</th>
            <th className="r">≤ 3 s</th>
            <th className="r">≤ 10 s</th>
            <th className="r">Failed</th>
            <th className="r">Gave up</th>
            <th className="r">Cache hits</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => {
            const w = withinShares(g);
            return (
              <tr key={`${g.key}|${g.provider ?? ""}`}>
                <td className={dim === "length" || dim === "client" ? undefined : "mono"}>
                  {keyLabel(dim, g.key)}
                  {g.provider && <span className="hint"> {g.provider}</span>}
                </td>
                <td className="r num">{formatCount(g.requests)}</td>
                <td className="r num">{ms(g.p50Ms)}</td>
                <td className="r num">{ms(g.p90Ms)}</td>
                <td className="r num">{ms(g.p95Ms)}</td>
                <td className="r num">{ms(g.p99Ms)}</td>
                <td className="r num">{pct(w.le1)}</td>
                <td className="r num">{pct(w.le3)}</td>
                <td className="r num">{pct(w.le10)}</td>
                <td className="r num">{pct(rate(g.failed, waited(g)))}</td>
                <td className="r num">{pct(rate(g.abandoned, waited(g)))}</td>
                <td className="r num">{pct(rate(g.cacheHits, g.answered))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">Percentiles and ≤ columns are over answered requests; Failed and Gave up over every request that made someone wait (refusals such as a word limit left out).</p>
    </div>
  );
}

function StreamingSection({ all, points, meta, loading, error, shown }: {
  all: SpeedGroup | null;
  points: ReturnType<typeof dailyFor>;
  meta: ResponseMeta | undefined;
  loading: boolean;
  error: unknown;
  shown: string;
}) {
  const has = all ? hasStreamData([all]) : false;
  const streamedLine = seriesOf(points, (s) => rate(s.streamed, s.streamKnown), formatDay);
  const ttfcLine = seriesOf(points, (s) => s.firstChunkP50Ms, formatDay);
  return (
    <Section id="speed-stream" title="Long texts: chunks and streaming" subtitle="Timeout plan Step 3" meta={meta} loading={loading} error={error}>
      {all && !has && <NoDataYet what="the backend does not record chunk_count, chunk_cache_hits, time_to_first_chunk_ms or streamed yet (timeout plan Step 3)." />}
      {all && has && (
        <>
          <div className="kpis">
            <Tile label="Streamed" value={pct(rate(all.streamed, all.streamKnown))} hint={`${formatCount(all.streamed)} of ${formatCount(all.streamKnown)} requests that say`} />
            <Tile label="Split into chunks" value={formatCount(all.chunked)} hint={all.chunked ? `${(rate(all.chunks, all.chunked) ?? 0).toFixed(1)} chunks each on average` : "none split yet"} />
            <Tile label="Chunk cache hit rate" value={pct(rate(all.chunkCacheHits, all.chunks))} hint={`${formatCount(all.chunkCacheHits)} of ${formatCount(all.chunks)} chunks`} />
            <Tile label="Time to first chunk (p50)" value={ms(all.firstChunkP50Ms)} hint={`p95 ${ms(all.firstChunkP95Ms)}`} />
          </div>
          <div className="grid-2">
            <div>
              <h3 className="hint">Streamed share per day ({shown})</h3>
              {streamedLine.values.length ? <LineChart label="Streamed share" labels={streamedLine.labels} values={streamedLine.values} format={formatRate} /> : <p className="empty">No data.</p>}
            </div>
            <div>
              <h3 className="hint">Time to first chunk, p50 per day ({shown})</h3>
              {ttfcLine.values.length ? <LineChart label="Time to first chunk p50" labels={ttfcLine.labels} values={ttfcLine.values} format={msFmt} /> : <p className="empty">No data.</p>}
            </div>
          </div>
        </>
      )}
    </Section>
  );
}

// ─── AI providers ─────────────────────────────────────────────────────────────

export function ProvidersScreen({ route, go }: Props) {
  const p = speedParams(route.params);
  // by=model: the daily series is per answering model (reused for nothing else here, but cached).
  const q = useSpeed(p.days, "model");
  const d = q.data?.data;
  const m = q.data?.meta;
  const tail = route.params.tail === "p95" ? "p95" : "p50";
  const set = (key: string, value: string) => go({ ...route.params, [key]: value || undefined });
  const answering = d ? groupsOf(d, "model") : [];
  const first = d ? groupsOf(d, "first_model") : [];
  const all = d ? overall(d) : null;
  const hedge = all ? hasHedgeData([all]) : false;
  const allDaily = d ? dailyFor(d, "*") : [];
  const hedgeLine = seriesOf(allDaily, (s) => rate(s.hedgeFired, s.chainRequests), formatDay);
  const loading = q.isLoading;

  return (
    <div className="page">
      <div className="page-head">
        <h1>AI providers</h1>
        <p className="muted">
          Which models answer, how fast, and how often the second model (hedge) or a fall-back had to step in. Provider failures by error code are on the Errors screen.
        </p>
      </div>
      <div className="filters" role="group" aria-label="Filters">
        <PeriodSelect days={p.days} set={(v) => set("days", v)} />
        <Select label="Heatmap shows" value={tail === "p50" ? undefined : "p95"} onChange={(v) => set("tail", v)} options={[["p95", "p95 (slow tail)"]]} allLabel="Median (p50)" />
      </div>

      <Section id="prov-models" title="By answering model" subtitle="The model whose answer the user got" meta={m} loading={loading} error={q.error} onRetry={() => void q.refetch()}>
        {d && <ModelTable rows={answering} />}
      </Section>

      <Section id="prov-hedge" title="Hedging and fall-back" subtitle="Timeout plan Step 2: a second model starts when the first is slow" loading={loading} error={q.error}>
        {all && !hedge && <NoDataYet what="the backend does not record hedge_fired, first_model or answered_model yet (timeout plan Step 2). Rules fall-back below is recorded already." />}
        {all && (
          <div className="kpis">
            {hedge && (
              <>
                <Tile label="Requests through the model chain" value={formatCount(all.chainRequests)} />
                <Tile label="Hedge fired" value={pct(rate(all.hedgeFired, all.chainRequests))} hint={`${formatCount(all.hedgeFired)} requests`} />
                <Tile label="Hedge won" value={pct(rate(all.hedgeWon, all.hedgeFired))} hint="of fired: the second model answered first" />
                <Tile label="Chain fell back" value={pct(rate(all.fellBack, all.chainRequests))} hint="another model answered, no hedge" />
                <Tile label="No model answered" value={pct(rate(all.chainFailed, all.chainRequests))} />
              </>
            )}
            <Tile label="Rules answered for the AI" value={pct(rate(all.rulesFallback, all.answered))} hint={`${formatCount(all.rulesFallback)} answers`} />
          </div>
        )}
        {hedge && hedgeLine.values.length > 0 && (
          <>
            <h3 className="hint">Hedge fired, share of chain requests per day</h3>
            <LineChart label="Hedge fired" labels={hedgeLine.labels} values={hedgeLine.values} format={formatRate} />
          </>
        )}
      </Section>

      <Section id="prov-first" title="First model tried" subtitle="How the first attempt went, before any hedge" loading={loading} error={q.error}>
        {d && (first.length ? <FirstModelTable rows={first} /> : <NoDataYet what="first_model is recorded from timeout plan Step 2 on." />)}
      </Section>

      <Section id="prov-hours" title={`${tail} latency by answering model and hour (UTC)`}
        subtitle="Stronger blue = slower. Shows which provider is slow at what time of day; hours with fewer than 5 answers are left empty." loading={loading} error={q.error}>
        {d && (d.hourly.some((h) => h.dim === "model") ? (
          <Heatmap caption={`${tail} latency by model and UTC hour`} showValues={false} columns={HOURS}
            rows={modelHourGrid(d, (s) => (tail === "p95" ? s.p95Ms : s.p50Ms), 5)} format={msFmt} />
        ) : <p className="empty">No data.</p>)}
      </Section>
    </div>
  );
}

function ModelTable({ rows }: { rows: SpeedGroup[] }) {
  if (!rows.length) return <p className="empty">No answers with a model in this period.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Model</th>
            <th>Provider</th>
            <th className="r">Answers</th>
            <th className="r">p50</th>
            <th className="r">p90</th>
            <th className="r">p95</th>
            <th className="r">p99</th>
            <th className="r">≤ 1 s</th>
            <th className="r">≤ 3 s</th>
            <th className="r">≤ 10 s</th>
            <th className="r">Model time p50</th>
            <th className="r">Model time p95</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => {
            const w = withinShares(g);
            return (
              <tr key={`${g.key}|${g.provider ?? ""}`}>
                <td className="mono">{g.key}</td>
                <td>{g.provider ?? "—"}</td>
                <td className="r num">{formatCount(g.answered)}</td>
                <td className="r num">{ms(g.p50Ms)}</td>
                <td className="r num">{ms(g.p90Ms)}</td>
                <td className="r num">{ms(g.p95Ms)}</td>
                <td className="r num">{ms(g.p99Ms)}</td>
                <td className="r num">{pct(w.le1)}</td>
                <td className="r num">{pct(w.le3)}</td>
                <td className="r num">{pct(w.le10)}</td>
                <td className="r num">{ms(g.aiP50Ms)}</td>
                <td className="r num">{ms(g.aiP95Ms)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">p50–p99 and ≤ columns: end-to-end server time of the answer. Model time: time inside model calls only (with a hedge, both calls count).</p>
    </div>
  );
}

function FirstModelTable({ rows }: { rows: SpeedGroup[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>First model</th>
            <th>Provider</th>
            <th className="r">Requests</th>
            <th className="r">First try p50</th>
            <th className="r">First try p95</th>
            <th className="r">Hedge fired</th>
            <th className="r">Hedge won</th>
            <th className="r">Fell back</th>
            <th className="r">No answer</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={`${g.key}|${g.provider ?? ""}`}>
              <td className="mono">{g.key}</td>
              <td>{g.provider ?? "—"}</td>
              <td className="r num">{formatCount(g.requests)}</td>
              <td className="r num">{ms(g.firstAttemptP50Ms)}</td>
              <td className="r num">{ms(g.firstAttemptP95Ms)}</td>
              <td className="r num">{pct(rate(g.hedgeFired, g.chainRequests))}</td>
              <td className="r num">{pct(rate(g.hedgeWon, g.hedgeFired))}</td>
              <td className="r num">{pct(rate(g.fellBack, g.chainRequests))}</td>
              <td className="r num">{pct(rate(g.chainFailed, g.chainRequests))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">First try: until the first model answered, failed, or was cut off for the hedge (so its p95 is capped near the hedge threshold). Hedge won is of the hedges fired.</p>
    </div>
  );
}

// ─── Waiting & after ──────────────────────────────────────────────────────────

const NEXT_DIMS: [string, string][] = [["task", "Task"], ["client", "App"]];

export function WaitingScreen({ route, go }: Props) {
  const p = speedParams(route.params);
  const sq = useSpeed(p.days, "client");
  const aq = useAfterSlow(p.days);
  const s = sq.data?.data;
  const a = aq.data?.data;
  const nextDim = route.params.dim === "task" || route.params.dim === "client" ? route.params.dim : "all";
  const nextKey = nextDim === "all" ? "*" : (route.params.key ?? "");
  const set = (key: string, value: string) => go({ ...route.params, [key]: value || undefined, ...(key === "dim" ? { key: undefined } : {}) });
  const all = s ? overall(s) : null;
  const clients = s ? groupsOf(s, "client") : [];
  const daily = s ? dailyFor(s, "*") : [];
  const waitLine = seriesOf(daily, (x) => x.waitP90Ms, formatDay);
  const gaveUpLine = seriesOf(daily, (x) => x.abandoned, formatDay);
  const keyOptions = a && nextDim !== "all" ? nextKeys(a.next, nextDim) : [];
  const effectiveKey = nextDim === "all" ? "*" : nextKey || keyOptions[0] || "";

  return (
    <div className="page">
      <div className="page-head">
        <h1>Waiting & after</h1>
        <p className="muted">
          How long people wait for an AI answer, how many give up, and what they do after a slow or failed answer compared with a fast one.
        </p>
      </div>
      <div className="filters" role="group" aria-label="Filters">
        <PeriodSelect days={p.days} set={(v) => set("days", v)} />
      </div>

      <Section id="wait-now" title="How long people wait" subtitle="Answered, failed and given-up requests (refusals left out)" meta={sq.data?.meta} loading={sq.isLoading} error={sq.error} onRetry={() => void sq.refetch()}>
        {sq.data && (!all || all.requests === 0) && <p className="empty">No AI requests in this period.</p>}
        {all && all.requests > 0 && (
          <div className="kpis">
            <Tile label="Wait, median" value={ms(all.waitP50Ms)} />
            <Tile label="Wait, p90" value={ms(all.waitP90Ms)} hint="1 in 10 waited longer" />
            <Tile label="Wait, p99" value={ms(all.waitP99Ms)} />
            <Tile label="Gave up waiting" value={formatCount(all.abandoned)} hint={`${pct(rate(all.abandoned, waited(all)))} of requests`} />
            <Tile label="App retried by itself" value={hasAutoRetryData([all]) ? formatCount(all.autoRetries) : "—"} hint={hasAutoRetryData([all]) ? "same Idempotency-Key" : "none, or not recorded yet"} />
          </div>
        )}
      </Section>

      <div className="grid-2">
        <Section id="wait-p90" title="Wait p90 per day" subtitle="All AI requests" loading={sq.isLoading} error={sq.error}>
          {waitLine.values.length ? <LineChart label="Wait p90" labels={waitLine.labels} values={waitLine.values} format={msFmt} /> : <p className="empty">No data.</p>}
        </Section>
        <Section id="wait-gaveup" title="Requests given up per day (499)" subtitle="The app stopped waiting before the answer" loading={sq.isLoading} error={sq.error}>
          {gaveUpLine.values.length ? <LineChart label="Given up" labels={gaveUpLine.labels} values={gaveUpLine.values} format={formatCount} /> : <p className="empty">No data.</p>}
        </Section>
      </div>

      <Section id="wait-apps" title="By app" subtitle="From the request's User-Agent: the website and the browser extension both read as Browser" loading={sq.isLoading} error={sq.error}>
        {s && (clients.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>App</th>
                  <th className="r">Requests</th>
                  <th className="r">Wait p50</th>
                  <th className="r">Wait p90</th>
                  <th className="r">Wait p99</th>
                  <th className="r">Within 3 s</th>
                  <th className="r">Failed</th>
                  <th className="r">Gave up</th>
                  <th className="r">App retries</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((g) => (
                  <tr key={g.key}>
                    <td>{keyLabel("client", g.key)}</td>
                    <td className="r num">{formatCount(g.requests)}</td>
                    <td className="r num">{ms(g.waitP50Ms)}</td>
                    <td className="r num">{ms(g.waitP90Ms)}</td>
                    <td className="r num">{ms(g.waitP99Ms)}</td>
                    <td className="r num">{pct(withinShares(g).le3)}</td>
                    <td className="r num">{pct(rate(g.failed, waited(g)))}</td>
                    <td className="r num">{pct(rate(g.abandoned, waited(g)))}</td>
                    <td className="r num">{formatCount(g.autoRetries)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="empty">No data.</p>)}
      </Section>

      <div className="filters" role="group" aria-label="After-answer filters">
        <Select label="After answers of" value={nextDim === "all" ? undefined : nextDim} onChange={(v) => set("dim", v)} options={NEXT_DIMS} allLabel="Everyone" />
        {nextDim !== "all" && (
          <Select label={nextDim === "task" ? "Task" : "App"} value={effectiveKey || undefined} onChange={(v) => set("key", v)}
            options={keyOptions.map((k) => [k, nextDim === "client" ? keyLabel("client", k) : k])} allLabel="Choose…" />
        )}
      </div>

      <Section id="after-next" title="What people did next" subtitle="Each answer, by how it went, and the same person's next step. Signed-in people with analytics consent only."
        meta={aq.data?.meta} loading={aq.isLoading} error={aq.error} onRetry={() => void aq.refetch()}>
        {a && <NextTable data={a} dim={nextDim} keyName={effectiveKey} />}
      </Section>

      <Section id="after-back" title={`Did they come back? (active in the last ${a?.thresholds.returnDays ?? 7} days)`}
        subtitle="People with AI answers before the last week, by how many of their answers were slow (> 3 s), failed or given up" loading={aq.isLoading} error={aq.error}>
        {a && <ComeBackTable data={a} days={p.days} />}
      </Section>
    </div>
  );
}

function NextTable({ data, dim, keyName }: { data: AfterSlow; dim: "all" | "task" | "client"; keyName: string }) {
  const rows = nextActionRows(data.next, dim, keyName);
  if (rows.every((r) => r.answers === 0)) return <p className="empty">No answers from signed-in people with analytics consent in this period.</p>;
  const t = data.thresholds;
  const diff = (v: number | null) => (v === null ? "" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pts`);
  const appRetryRecorded = data.next.some((r) => r.action === "app_retry");
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Answer was</th>
            <th className="r">Answers</th>
            {ACTIONS.map((act: NextAction) => (
              <th key={act} className="r">{actionLabel(act, t)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.outcome}>
              <th scope="row">{outcomeLabel(r.outcome, t)}</th>
              <td className="r num">{formatCount(r.answers)}</td>
              {ACTIONS.map((act) => (
                <td key={act} className="r num" title={r.outcome === "fast" ? undefined : `vs fast answers: ${diff(r.vsFast[act]) || "no data"}`}>
                  {pct(r.shares[act])}
                  {r.vsFast[act] !== null && <div className="hint">{diff(r.vsFast[act])}</div>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        Each row adds up to 100 %. The small line under a share is the difference from fast answers in percentage points: a higher “Left” or “Ran the same text again”
        after slow answers than after fast ones is the cost of the wait. Time runs from the end of the answer to the start of the next AI request.
        The apps' own checks while typing change the text, so they count as “Kept using”, not as running it again.
        {!appRetryRecorded && " The app's own repeats are not recorded yet (auto_retry), so they count as “Ran the same text again”."}
      </p>
    </div>
  );
}

function ComeBackTable({ data, days }: { data: AfterSlow; days: number }) {
  if (days === 7) return <p className="empty">Needs a longer period: pick 28 or 90 days.</p>;
  if (!data.comeBack.length) return <p className="empty">No data.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Slow, failed or given-up answers</th>
            <th className="r">People</th>
            <th className="r">Their answers</th>
            <th className="r">Came back</th>
          </tr>
        </thead>
        <tbody>
          {data.comeBack.map((b) => (
            <tr key={b.bucket}>
              <td>{BUCKET_LABEL[b.bucket]}</td>
              <td className="r num">{formatCount(b.users)}</td>
              <td className="r num">{formatCount(b.answers)}</td>
              <td className="r num">
                {pct(rate(b.returned, b.users))}
                {b.users < MIN_PEOPLE && <span className="tag" title={`Fewer than ${MIN_PEOPLE} people: too few to compare`}>few</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        A signal, not proof: people who use Yigly a lot see more answers of every kind, and long texts are both slower and written by different people. Compare
        rows of similar size, and over time.
      </p>
    </div>
  );
}
