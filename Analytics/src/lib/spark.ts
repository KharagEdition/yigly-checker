/**
 * SVG path for a sparkline: values scaled into a w×h box with `pad` inside. A flat series sits in the
 * middle; fewer than two points draws nothing.
 */
export function sparkPath(values: number[], w: number, h: number, pad = 2): { d: string; last: [number, number] | null } {
  const pts = values.filter((v) => Number.isFinite(v));
  if (pts.length < 2) return { d: "", last: null };
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min;
  const step = (w - pad * 2) / (pts.length - 1);
  const y = (v: number) => (span === 0 ? h / 2 : pad + (h - pad * 2) * (1 - (v - min) / span));
  const coords = pts.map((v, i) => [pad + i * step, y(v)] as [number, number]);
  const d = coords.map(([x, yy], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${yy.toFixed(1)}`).join(" ");
  return { d, last: coords[coords.length - 1] ?? null };
}
