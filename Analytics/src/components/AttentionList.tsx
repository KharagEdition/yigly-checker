import type { AttentionItem } from "../../../shared/analytics-contract";
import { sortAttention } from "../lib/attention";
import { formatAgo } from "../lib/format";
import { toHash, type ScreenId } from "../lib/route";

const SEV_LABEL = { critical: "Critical", warn: "Warning", info: "Watch" } as const;

export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (!items.length) return <p className="empty">Nothing unusual since yesterday.</p>;
  return (
    <ul className="attention">
      {sortAttention(items).map((it) => (
        <li key={it.id}>
          <span className="sev" data-sev={it.severity}>
            {SEV_LABEL[it.severity]}
          </span>
          <span className="att-title">{it.title}</span>
          <span className="att-meta">
            <a href={toHash(it.screen as ScreenId, it.params ?? {})}>Open</a>
            <span className="hint"> · {formatAgo(it.since)}</span>
          </span>
          <span className="att-why">{it.why}</span>
        </li>
      ))}
    </ul>
  );
}
