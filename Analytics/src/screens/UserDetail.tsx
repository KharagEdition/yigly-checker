import { useState } from "react";
import type { TimelineItem, UserDetail } from "../../../shared/analytics-contract";
import { useTimeline, useUser } from "../api/hooks";
import { useAuth } from "../auth/AuthContext";
import { RevealText } from "../components/RevealText";
import { ErrorBox, Freshness, Section, Skeleton } from "../components/Section";
import { countryName, formatAgo, formatCount, formatDay } from "../lib/format";
import { describeProps, groupByDay, locationNote } from "../lib/users";

export function UserDetailScreen({ uid, backHref }: { uid: string; backHref: string }) {
  const u = useUser(uid);
  const { state } = useAuth();
  const canReveal = state.phase === "ready" && state.access.kind === "staff" && state.access.me.canRevealText;
  const d = u.data?.data;
  return (
    <div className="page">
      <a href={backHref}>← Users</a>
      {u.error ? (
        <ErrorBox error={u.error} onRetry={() => void u.refetch()} />
      ) : !d ? (
        <Skeleton h={120} />
      ) : (
        <>
          <div className="page-head">
            <h1>{d.displayName ?? d.email ?? d.uid}</h1>
            <span className="muted">{d.email}</span>
            <span className="role">{d.plan}</span>
            <Freshness meta={u.data?.meta} />
          </div>
          <p className="hint">
            uid {d.uid} · joined {formatDay(d.createdAt)}
            {d.signupPlatform ? ` on ${d.signupPlatform}` : ""} · last seen {d.lastSeenAt ? formatAgo(d.lastSeenAt) : "never"} · role {d.role}
          </p>
          <Summary d={d} />
          <IpHistory d={d} />
          <div className="grid-2">
            <Flags d={d} />
            <Feedback d={d} />
          </div>
        </>
      )}
      <Timeline uid={uid} canReveal={canReveal} />
    </div>
  );
}

function Summary({ d }: { d: UserDetail }) {
  const loc = locationNote(d);
  const p = d.profile;
  return (
    <div className="cards">
      <div className="card">
        <h3>Words</h3>
        <p className="big num">{formatCount(d.words.month)}</p>
        <p className="hint">
          this month{d.words.monthLimit ? ` of ${formatCount(d.words.monthLimit)}` : ", no limit"} · {formatCount(d.words.today)} today
        </p>
      </div>
      <div className="card">
        <h3>Checks</h3>
        <p className="big num">{formatCount(d.checks.last7)}</p>
        <p className="hint">last 7 days · {formatCount(d.checks.last28)} in 28 days</p>
      </div>
      <div className="card">
        <h3>Health</h3>
        {d.health ? (
          <>
            <p className="big num">{d.health.score}</p>
            {d.health.deductions.length === 0 ? (
              <p className="hint">Nothing points to churn.</p>
            ) : (
              <ul className="reasons">
                {d.health.deductions.map((x) => (
                  <li key={x.code}>
                    <strong>−{x.points}</strong> {x.label}: <span className="muted">{x.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="hint">Not scored yet.</p>
        )}
      </div>
      <div className="card">
        <h3>About (stated)</h3>
        <p className="hint">
          {[p.ageGroup, p.gender, p.occupation, p.tibetanLevel && `Tibetan: ${p.tibetanLevel}`].filter(Boolean).join(" · ") || "No profile"}
        </p>
        <p className="hint">Country: {countryName(p.country)}</p>
        <p className="hint">
          Consent: analytics {p.consent.analytics ? "yes" : "no"} · research {p.consent.research ? "yes" : "no"} · marketing {p.consent.marketing ? "yes" : "no"}
        </p>
        {loc && <p className="note">{loc}</p>}
      </div>
    </div>
  );
}

function IpHistory({ d }: { d: UserDetail }) {
  return (
    <Section id="ips" title="IP and location history" subtitle="Raw IPs are safety data: use them for abuse and support only">
      {d.ipHistoryRedacted ? (
        <p className="empty">Raw IPs are shown to owner and admin only.</p>
      ) : d.ipHistory.length === 0 ? (
        <p className="empty">No requests recorded.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>IP</th>
                <th>Location</th>
                <th>Network</th>
                <th>First seen</th>
                <th>Last seen</th>
                <th className="r">Requests</th>
              </tr>
            </thead>
            <tbody>
              {d.ipHistory.map((ip) => (
                <tr key={ip.ip}>
                  <td className="mono">{ip.ip}</td>
                  <td>{[ip.city, ip.region, countryName(ip.country)].filter(Boolean).join(", ")}</td>
                  <td>
                    {ip.asnOrg ?? "—"}
                    {ip.isDatacenter && <span className="tag">data centre</span>}
                  </td>
                  <td className="num">{formatDay(ip.firstSeen)}</td>
                  <td className="num">{formatAgo(ip.lastSeen)}</td>
                  <td className="r num">{formatCount(ip.requests)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Flags({ d }: { d: UserDetail }) {
  return (
    <Section id="flags" title="Risk flags" subtitle="Each says which rule fired; blocking stays manual">
      {d.riskFlags.length === 0 ? (
        <p className="empty">No flags.</p>
      ) : (
        <ul className="reasons">
          {d.riskFlags.map((f) => (
            <li key={f.rule}>
              <strong>{f.label}</strong> <span className="hint">({f.rule})</span>
              <div className="muted">{f.detail}</div>
              <div className="hint">
                {formatDay(f.firstSeen)} – {formatAgo(f.lastSeen)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Feedback({ d }: { d: UserDetail }) {
  return (
    <Section id="feedback" title="Feedback">
      {d.feedback.length === 0 ? (
        <p className="empty">No feedback.</p>
      ) : (
        <ul className="reasons">
          {d.feedback.map((f) => (
            <li key={f.ts}>
              <strong>{f.rating ?? "—"}</strong>
              {f.rating !== null && "/5"} {f.reason?.replace(/_/g, " ")} <span className="hint">· {f.platform} · {formatAgo(f.ts)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const KIND_LABEL: Record<TimelineItem["kind"], string> = { event: "Event", check: "Check", signin: "Sign-in", feedback: "Feedback", plan: "Plan", error: "Error" };

function Timeline({ uid, canReveal }: { uid: string; canReveal: boolean }) {
  const t = useTimeline(uid);
  const [reveal, setReveal] = useState<string | null>(null);
  const items = t.data?.pages.flatMap((p) => p.data.items) ?? [];
  return (
    <Section id="timeline" title="Timeline" subtitle="Newest first. Events carry short codes only; text is never shown here."
      meta={t.data?.pages[0]?.meta} loading={t.isLoading} error={t.error} onRetry={() => void t.refetch()}>
      {!canReveal && <p className="hint">Reading a user's text is limited to owner and admin.</p>}
      {items.length === 0 ? (
        <p className="empty">No activity.</p>
      ) : (
        groupByDay(items).map((g) => (
          <div key={g.day} className="tl-day">
            <h3>{formatDay(g.day)}</h3>
            <ol className="tl">
              {g.items.map((it, i) => (
                <li key={`${it.ts}-${i}`} data-kind={it.kind}>
                  <span className="tl-time num">{it.ts.slice(11, 16)}</span>
                  <span className="tl-kind">{KIND_LABEL[it.kind]}</span>
                  <span className="tl-name">{it.name.replace(/_/g, " ")}</span>
                  <span className="hint">
                    {[it.platform, it.ipCountry && `IP ${it.ipCountry}`, describeProps(it.props)].filter(Boolean).join(" · ")}
                  </span>
                  {canReveal && it.requestId && (
                    <button className="btn-link" onClick={() => setReveal(it.requestId!)}>
                      View text
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </div>
        ))
      )}
      {t.hasNextPage && (
        <button className="btn" onClick={() => void t.fetchNextPage()} disabled={t.isFetchingNextPage}>
          {t.isFetchingNextPage ? "Loading…" : "Load older"}
        </button>
      )}
      {reveal && <RevealText uid={uid} requestId={reveal} onClose={() => setReveal(null)} />}
    </Section>
  );
}
