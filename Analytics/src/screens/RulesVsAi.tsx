import { useRulesVsAi } from "../api/hooks";
import { BarList } from "../components/Charts";
import { Section } from "../components/Section";
import { formatCount, formatRate } from "../lib/format";
import type { Route } from "../lib/route";
import { languageRates, MIN_FIRED, rulesForReview } from "../lib/screens";
import { Select } from "./Funnel";

const LANG: Record<string, string> = { bo: "Tibetan", en: "English" };
const rate = (r: number | null) => (r === null ? "—" : formatRate(r));

export function RulesVsAiScreen({ route, go }: { route: Route; go: (p: Record<string, string | undefined>) => void }) {
  const language = route.params.language;
  const q = useRulesVsAi(language);
  const d = q.data?.data;
  const rules = d ? rulesForReview(d.rules) : [];
  return (
    <div className="page">
      <div className="page-head">
        <h1>Rules vs AI</h1>
        <p className="muted">
          On every AI check the server also runs the rules on the same text. "Both" = both found the fix; "rules only" = possible false alarm; "AI only" = a rule we are missing.
        </p>
      </div>
      <div className="filters">
        <Select label="Language" value={language} onChange={(v) => go({ language: v || undefined })} options={[["bo", "Tibetan"], ["en", "English"]]} />
      </div>

      <Section id="langs" title="By language" meta={q.data?.meta} loading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Language</th>
                <th className="r">Checks</th>
                <th className="r" title="Of the rules' fixes, share the AI made too">Agreement</th>
                <th className="r" title="Of the rules' fixes, share the AI did not make">Possible false alarms</th>
                <th className="r" title="Of the AI's fixes, share the rules caught too">Rules cover</th>
                <th className="r">Accepted: rule fixes</th>
                <th className="r">Accepted: AI fixes</th>
              </tr>
            </thead>
            <tbody>
              {d?.languages.map((l) => {
                const r = languageRates(l);
                return (
                  <tr key={l.language}>
                    <td>{LANG[l.language] ?? l.language}</td>
                    <td className="r num">{formatCount(l.checks)}</td>
                    <td className="r num">{rate(r.agreement)}</td>
                    <td className="r num">{rate(r.falseAlarm)}</td>
                    <td className="r num">{rate(r.coverage)}</td>
                    <td className="r num">{rate(l.acceptRules)}</td>
                    <td className="r num">{rate(l.acceptAi)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="rules" title="Rules to review" subtitle={`Most possible false alarms first (rules that fired at least ${MIN_FIRED} times)`}
        meta={q.data?.meta} loading={q.isLoading} error={q.error}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Rule</th>
                <th>Type</th>
                <th className="r">Fired</th>
                <th className="r">AI agreed</th>
                <th className="r">Possible false alarms</th>
                <th className="r">Users accepted</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={`${r.language}:${r.ruleId}`} className={r.judged ? undefined : "muted"}>
                  <td className="mono">{r.ruleId}</td>
                  <td>{r.errorType.replace(/_/g, " ")}</td>
                  <td className="r num">{formatCount(r.fired)}</td>
                  <td className="r num">{rate(r.agreement)}</td>
                  <td className="r num">{r.judged ? <strong>{rate(r.falseAlarm)}</strong> : "too few"}</td>
                  <td className="r num">{rate(r.accept)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Example texts for a rule come only from users who opted in to research (plan D4), through the audited text viewer.</p>
      </Section>

      <Section id="misses" title="What the rules miss" subtitle="AI-only fixes by error type: candidates for new rules" meta={q.data?.meta} loading={q.isLoading} error={q.error}>
        {d && (
          <BarList items={d.misses.map((m) => ({ ...m, label: `${LANG[m.language] ?? m.language}: ${m.errorType.replace(/_/g, " ")}` }))}
            value={(m) => m.aiOnly} format={formatCount} />
        )}
      </Section>
    </div>
  );
}
