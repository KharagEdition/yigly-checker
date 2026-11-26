import type { ReactNode } from "react";
import type { ResponseMeta } from "../../../shared/analytics-contract";
import { ApiError } from "../api/client";
import { formatAgo, formatDay } from "../lib/format";

/** "Updated 17 min ago · 20 Nov – 27 Nov · agg_funnel_weekly": every number says how old it is and where it came from. */
export function Freshness({ meta }: { meta: ResponseMeta | undefined }) {
  if (!meta) return null;
  const source = meta.sqlVersion ? `${meta.source} (${meta.sqlVersion})` : meta.source;
  if (meta.computedAt === null) {
    return <span className="hint fresh">Not computed yet: the hourly job has not built {meta.source}.</span>;
  }
  return (
    <span className="hint fresh">
      {meta.stale && <span className="tag" title="Older than the job's schedule allows">stale</span>} Updated {formatAgo(meta.computedAt)} ·{" "}
      {formatDay(meta.window.from)} – {formatDay(meta.window.to)} · <span title="Data source">{source}</span>
    </span>
  );
}

export function Skeleton({ h = 18, w = "100%" }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} aria-hidden />;
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong.";
  const rid = error instanceof ApiError ? error.requestId : null;
  return (
    <div className="error-box" role="alert">
      <span aria-hidden>⚠</span>
      <span>{msg}</span>
      {rid && <span className="hint">Request {rid}</span>}
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

interface SectionProps {
  title: string;
  subtitle?: ReactNode;
  meta?: ResponseMeta;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  children?: ReactNode;
  id?: string;
}

export function Section({ title, subtitle, meta, loading, error, onRetry, children, id }: SectionProps) {
  const headingId = id ? `${id}-h` : undefined;
  return (
    <section className="section" aria-labelledby={headingId} aria-busy={loading || undefined}>
      <div className="section-head">
        <h2 id={headingId}>{title}</h2>
        {subtitle && <span className="muted">{subtitle}</span>}
        <Freshness meta={meta} />
      </div>
      {error ? (
        <ErrorBox error={error} onRetry={onRetry} />
      ) : loading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Skeleton h={20} w="60%" />
          <Skeleton h={20} />
          <Skeleton h={20} w="80%" />
        </div>
      ) : (
        children
      )}
    </section>
  );
}
