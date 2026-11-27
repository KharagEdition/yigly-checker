import type { DemographicBreakdown } from "../../../shared/analytics-contract";
import { useWhoWhere } from "../api/hooks";
import { BarList, Heatmap } from "../components/Charts";
import { Section } from "../components/Section";
import { countryName, formatCount, formatRate, formatValue } from "../lib/format";
import { matchShare, mismatches } from "../lib/screens";

const DIM_LABEL: Record<DemographicBreakdown["dimension"], string> = {
  age_group: "Age group",
  gender: "Gender",
  occupation: "Occupation",
  tibetan_level: "Tibetan level",
  writes_for: "Writes for",
  heard_from: "Heard about Yigly from",
};

export function WhoWhereScreen() {
  const q = useWhoWhere();
  const d = q.data?.data;
  const share = d ? matchShare(d.statedVsIp) : null;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Who & where</h1>
        <p className="muted">What people tell us (profile) against where their requests come from (IP), and how fast we answer them.</p>
      </div>

      <Section id="mismatch" title="Stated country vs IP country"
        subtitle={share === null ? undefined : `${formatRate(share)} connect from the country they gave`}
        meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {d && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Says</th>
                  <th>Connects from</th>
                  <th className="r">People</th>
                </tr>
              </thead>
              <tbody>
                {mismatches(d.statedVsIp).map((r) => (
                  <tr key={`${r.stated}-${r.ip}`}>
                    <td>{r.stated ? countryName(r.stated) : <span className="muted">not given</span>}</td>
                    <td>{countryName(r.ip)}</td>
                    <td className="r num">{formatCount(r.users)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">VPNs, travel and diaspora explain most of these; a cluster from one data-centre network is worth a look in Bots & abuse.</p>
          </div>
        )}
      </Section>

      <Section id="latency" title="Median response time by IP country and hour (UTC)"
        subtitle="Darker = slower. Where a row is dark at its busy hours, a closer server would help."
        meta={q.data?.meta} loading={q.isLoading} error={q.error}>
        {d && (
          <Heatmap caption="Median latency by country and UTC hour" showValues={false}
            columns={Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"))}
            rows={[...d.latency].sort((a, b) => b.requests - a.requests).map((r) => ({ label: countryName(r.country), sub: `${formatCount(r.requests)} requests`, values: r.p50ByHour }))}
            format={(v) => formatValue(v, "ms")} />
        )}
      </Section>

      <div className="grid-2">
        {d?.demographics.map((dim) => (
          <Section key={dim.dimension} id={dim.dimension} title={DIM_LABEL[dim.dimension]} subtitle="Stated in the profile">
            <BarList items={dim.buckets} value={(b) => b.users} format={formatCount} />
          </Section>
        ))}
      </div>
      <p className="hint">Under-18s and people without analytics consent are counted here but never named (plan D3).</p>
    </div>
  );
}
