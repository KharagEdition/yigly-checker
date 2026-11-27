import { finiteRange, heatLevel, withShares } from "../lib/screens";

/**
 * Heatmap as an HTML table: sequential blue (one hue, light → dark), every cell keeps its number as
 * text and a tooltip, so colour is never the only carrier. Empty cells = no data.
 */
export function Heatmap({ caption, columns, rows, format, showValues = true }: {
  caption: string;
  columns: string[];
  rows: { label: string; sub?: string; values: (number | null)[] }[];
  format: (v: number) => string;
  showValues?: boolean;
}) {
  const [min, max] = finiteRange(rows.flatMap((r) => r.values));
  return (
    <div className="table-wrap">
      <table className={showValues ? "heat" : "heat compact"}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {columns.map((c) => (
              <th key={c} scope="col" className="r">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">
                {r.label}
                {r.sub && <div className="hint">{r.sub}</div>}
              </th>
              {r.values.map((v, i) => {
                const level = heatLevel(v, min, max);
                return (
                  <td key={i} className="heat-cell num" data-level={level ?? undefined}
                    title={v === null ? `${r.label}, ${columns[i]}: no data` : `${r.label}, ${columns[i]}: ${format(v)}`}>
                    {v === null ? "" : showValues ? format(v) : <span className="sr-only">{format(v)}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Horizontal bars for a breakdown (one series, so one colour; the label names it). */
export function BarList<T extends { label: string }>({ items, value, format }: {
  items: T[];
  value: (t: T) => number;
  format: (v: number) => string;
}) {
  if (!items.length) return <p className="empty">No data.</p>;
  return (
    <div className="bars">
      {withShares(items, value).map((it) => (
        <div className="bar-row" key={it.label} title={`${it.label}: ${format(value(it))} (${Math.round(it.share * 100)}%)`}>
          <span className="bar-label">{it.label}</span>
          <span className="bar-track" aria-hidden>
            <span className="bar-fill" style={{ width: `${(it.ofMax * 100).toFixed(1)}%` }} />
          </span>
          <span className="bar-num num">
            {format(value(it))} <span className="hint">{Math.round(it.share * 100)}%</span>
          </span>
        </div>
      ))}
    </div>
  );
}
