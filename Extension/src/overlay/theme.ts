// The overlay follows the page's own background, not only the system setting, so a dark pill does
// not land on a white page (plan §9).

/** "rgb(r, g, b)" / "rgba(r, g, b, a)" → [r, g, b, a], or null. */
export function parseColor(css: string): [number, number, number, number] | null {
  const m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(css.trim());
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => parseFloat(v ?? "0"));
  return [r ?? 0, g ?? 0, b ?? 0, a];
}

/** Relative luminance (WCAG) of an sRGB colour, 0 (black) to 1 (white). */
export function luminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * True when the first solid background behind `el` (itself, then its ancestors) is dark. A page
 * with no background anywhere is light, unless it asks for a dark colour scheme.
 */
export function pageIsDark(el: Element): boolean {
  const win = el.ownerDocument.defaultView;
  if (!win) return false;
  for (let node: Element | null = el; node; node = node.parentElement) {
    const c = parseColor(win.getComputedStyle(node).backgroundColor);
    if (c && c[3] >= 0.5) return luminance(c[0], c[1], c[2]) < 0.2;
  }
  const scheme = win.getComputedStyle(el.ownerDocument.documentElement).colorScheme || "";
  return /\bdark\b/.test(scheme) && !/\blight\b/.test(scheme);
}
