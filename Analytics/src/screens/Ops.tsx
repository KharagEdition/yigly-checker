import { useMemo } from "react";
import { useBots, useErrors, usePayments, useUsage } from "../api/hooks";
import { useAuth } from "../auth/AuthContext";
import { BarList } from "../components/Charts";
import { LineChart } from "../components/LineChart";
import { Section } from "../components/Section";
import { countryName, formatAgo, formatCount, formatDay, formatUsd } from "../lib/format";
import { toHash } from "../lib/route";
import { PLATFORM_LABEL } from "./Funnel";

/** Bots & abuse, Usage & cost, Errors, Payments: list-and-chart screens on one pattern. */

export function BotsScreen() {
  const { state } = useAuth();
  const role = state.phase === "ready" && state.access.kind === "staff" ? state.access.me.role : null;
  if (role !== "owner" && role !== "admin") {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Bots & abuse</h1>
        </div>
        <section className="section">
          <p>Owner and admin only: flags cover accounts that turned analytics off, so analysts do not see them.</p>
        </section>
      </div>
    );
  }
  return <BotsList />;
}

function BotsList() {
  const q = useBots();
  const flags = [...(q.data?.data.flags ?? [])].sort((a, b) => b.score - a.score);
  return (
    <div className="page">
      <div className="page-head">
        <h1>Bots & abuse</h1>
        <p className="muted">Risk flags per IP and per account. Each says which rule fired and on what evidence. Blocking stays manual (admin blocklist).</p>
      </div>
      <Section id="flags" title="Flags" subtitle="Highest score first" meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {flags.length === 0 && <p className="empty">No flags.</p>}
        <ul className="risk-list">
          {flags.map((f) => (
            <li key={`${f.subject.kind}:${f.subject.id}:${f.rule}`}>
              <div className="risk-head">
                <span className="score num" aria-label={`Risk score ${f.score} of 100`}>{f.score}</span>
                <strong>{f.label}</strong>
                <span className="hint">({f.rule})</span>
                {f.blocked && <span className="tag">blocked</span>}
              </div>
              <div>
                {f.subject.kind === "account" ? (
                  <a href={toHash("users", {}, [f.subject.id])}>{f.subject.label}</a>
                ) : (
                  <span className="mono">{f.subject.label}</span>
                )}{" "}
                <span className="hint">
                  {f.subject.kind === "ip" ? "IP (hashed)" : "account"} · {countryName(f.subject.country)} · {f.subject.asnOrg ?? "unknown network"}
                </span>
                {f.subject.isDatacenter && <span className="tag">data centre</span>}
              </div>
              <div className="muted">{f.detail}</div>
              <div className="hint">
                {formatCount(f.requests)} requests · {f.accounts} account{f.accounts === 1 ? "" : "s"} · since {formatDay(f.firstSeen)} · last {formatAgo(f.lastSeen)}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

export function UsageScreen() {
  const q = useUsage();
  const d = q.data?.data;
  const daily = useMemo(() => (d ? { labels: d.daily.map((x) => formatDay(x.day)), words: d.daily.map((x) => x.words), cost: d.daily.map((x) => x.costUsd) } : null), [d]);
  return (
    <div className="page">
      <div className="page-head">
        <h1>Usage & cost</h1>
        <p className="muted">Words checked and what the AI cost us, by plan, feature and platform.</p>
      </div>
      <div className="grid-2">
        <Section id="words" title="Words per day" meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
          {daily && <LineChart label="Words" labels={daily.labels} values={daily.words} format={formatCount} />}
        </Section>
        <Section id="cost" title="AI cost per day" subtitle="USD, from ai_usage" meta={q.data?.meta} loading={q.isLoading} error={q.error}>
          {daily && <LineChart label="AI cost" labels={daily.labels} values={daily.cost} format={formatUsd} />}
        </Section>
      </div>
      <Section id="plans" title="By plan" meta={q.data?.meta} loading={q.isLoading} error={q.error}>
        {d && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Plan</th>
                  <th className="r">Users</th>
                  <th className="r">Words</th>
                  <th className="r">AI cost</th>
                  <th className="r">Cost per user</th>
                  <th className="r">Cost per 1,000 words</th>
                </tr>
              </thead>
              <tbody>
                {d.byPlan.map((p) => (
                  <tr key={p.plan}>
                    <td>{p.plan}</td>
                    <td className="r num">{formatCount(p.users)}</td>
                    <td className="r num">{formatCount(p.words)}</td>
                    <td className="r num">{formatUsd(p.costUsd)}</td>
                    <td className="r num">{p.users ? formatUsd(p.costUsd / p.users) : "—"}</td>
                    <td className="r num">{p.words ? formatUsd((p.costUsd / p.words) * 1000) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <div className="grid-2">
        <Section id="features" title="Words by feature" loading={q.isLoading} error={q.error}>
          {d && <BarList items={d.byFeature.map((x) => ({ ...x, label: x.feature }))} value={(x) => x.words} format={formatCount} />}
        </Section>
        <Section id="platforms" title="Words by platform" loading={q.isLoading} error={q.error}>
          {d && <BarList items={d.byPlatform.map((x) => ({ ...x, label: PLATFORM_LABEL[x.platform] ?? x.platform }))} value={(x) => x.words} format={formatCount} />}
        </Section>
      </div>
      <Section id="near" title="Near their limit" subtitle="Heavy users close to the plan or fair-use limit" loading={q.isLoading} error={q.error}>
        {d && d.nearLimit.length === 0 && <p className="empty">Nobody near a limit.</p>}
        {d && d.nearLimit.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Plan</th>
                  <th className="r">Words</th>
                  <th className="r">Limit</th>
                  <th className="r">Used</th>
                </tr>
              </thead>
              <tbody>
                {d.nearLimit.map((u) => (
                  <tr key={u.uid}>
                    <td><a href={toHash("users", {}, [u.uid])}>{u.displayName ?? u.email ?? u.uid}</a></td>
                    <td>{u.plan}</td>
                    <td className="r num">{formatCount(u.words)}</td>
                    <td className="r num">{formatCount(u.limit)}</td>
                    <td className="r num">{u.limit ? `${Math.round((u.words / u.limit) * 100)}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

export function ErrorsScreen() {
  const q = useErrors();
  const d = q.data?.data;
  const daily = useMemo(() => (d ? { labels: d.daily.map((x) => formatDay(x.day)), client: d.daily.map((x) => x.client), ai: d.daily.map((x) => x.ai), server: d.daily.map((x) => x.server5xx) } : null), [d]);
  return (
    <div className="page">
      <div className="page-head">
        <h1>Errors</h1>
        <p className="muted">Errors users saw in the apps, AI provider failures and server 5xx. Codes only, never text.</p>
      </div>
      {/* Three measures of different size: three small charts, not one chart with three scales. */}
      <div className="grid-3">
        <Section id="e-client" title="App errors per day" meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
          {daily && <LineChart label="App errors" labels={daily.labels} values={daily.client} format={formatCount} />}
        </Section>
        <Section id="e-ai" title="AI failures per day" loading={q.isLoading} error={q.error}>
          {daily && <LineChart label="AI failures" labels={daily.labels} values={daily.ai} format={formatCount} />}
        </Section>
        <Section id="e-5xx" title="Server 5xx per day" loading={q.isLoading} error={q.error}>
          {daily && <LineChart label="Server 5xx" labels={daily.labels} values={daily.server} format={formatCount} />}
        </Section>
      </div>
      <Section id="client" title="App errors" subtitle="By code, screen and app version" loading={q.isLoading} error={q.error}>
        {d && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Screen</th>
                  <th>Platform</th>
                  <th>Version</th>
                  <th className="r">Count</th>
                  <th className="r">People</th>
                </tr>
              </thead>
              <tbody>
                {[...d.client].sort((a, b) => b.count - a.count).map((e) => (
                  <tr key={`${e.code}|${e.screen}|${e.platform}|${e.appVersion}`}>
                    <td className="mono">{e.code}</td>
                    <td>{e.screen ?? "—"}</td>
                    <td>{PLATFORM_LABEL[e.platform] ?? e.platform}</td>
                    <td>{e.appVersion ?? "—"}</td>
                    <td className="r num">{formatCount(e.count)}</td>
                    <td className="r num">{formatCount(e.users)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <div className="grid-2">
        <Section id="ai" title="AI failures by provider" loading={q.isLoading} error={q.error}>
          {d && <BarList items={d.ai.map((x) => ({ ...x, label: `${x.provider}: ${x.errorCode}` }))} value={(x) => x.count} format={formatCount} />}
        </Section>
        <Section id="server" title="Server errors by endpoint" loading={q.isLoading} error={q.error}>
          {d && <BarList items={d.server.map((x) => ({ ...x, label: `${x.endpoint} → ${x.status}` }))} value={(x) => x.count} format={formatCount} />}
        </Section>
      </div>
    </div>
  );
}

export function PaymentsScreen() {
  const q = usePayments();
  const d = q.data?.data;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Payments</h1>
        <p className="muted">No payment provider is connected yet (plan §8). Until then this shows the apps' plan and purchase events.</p>
      </div>
      <Section id="pay" title="Plan and purchase events" meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        {d?.status === "not_wired" && (
          <p className="note">Conversion by plan and country, decline reasons and renewals appear here once billing webhooks write billing_events.</p>
        )}
        {d && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Platform</th>
                  <th className="r">Count</th>
                </tr>
              </thead>
              <tbody>
                {d.clientEvents.map((e) => (
                  <tr key={`${e.event}|${e.platform}`}>
                    <td className="mono">{e.event}</td>
                    <td>{PLATFORM_LABEL[e.platform] ?? e.platform}</td>
                    <td className="r num">{formatCount(e.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
