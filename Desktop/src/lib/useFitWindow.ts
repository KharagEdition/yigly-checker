// Keeps a card-like window (the suggestion card, the selection popup) as tall as its content, and
// makes sure content the window cannot show scrolls instead of being cut off.
//
// The panel's parts are `.panel-head`, `.panel-body` (the part that scrolls) and optionally a
// `.panel-foot`. The window height is sent to the core, which clamps it and keeps it on screen.

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Space around the panel inside the window (see `.panel` in styles.css). */
const PANEL_INSET = 6;
/** Pixels added to the body's measured height (see contentHeight). */
const BODY_SLACK = 6;

/**
 * The window height that shows the whole panel without scrolling: the natural height of each
 * part. The scrolling body counts its items (plus padding and gaps), not its scroll height:
 * that never drops below the space the body has now, so the window could grow but never shrink.
 */
export function wantedHeight(panel: HTMLElement): number {
  let h = 2; // the panel's border
  for (const part of Array.from(panel.children) as HTMLElement[]) {
    h += part.classList.contains("panel-body") ? contentHeight(part) : part.getBoundingClientRect().height;
  }
  return Math.ceil(h + PANEL_INSET * 2);
}

/**
 * The body's natural height: measured for a moment unclamped (no flex sizing). Its overflow is
 * left alone: changing it would drop the scrollbar's gutter and measure at a wider width than shown.
 * An unclamped body has nothing to scroll, so the browser puts it back at the top: the place the
 * user had scrolled to is restored.
 */
function contentHeight(body: HTMLElement): number {
  const saved = body.style.cssText;
  const scrolled = body.scrollTop;
  body.style.flex = "none";
  body.style.height = "auto";
  const h = body.getBoundingClientRect().height;
  body.style.cssText = saved;
  body.scrollTop = scrolled;
  // A little slack: at 125–150 % scaling, rounding can leave the content a few pixels taller.
  return h + BODY_SLACK;
}

/** How long the window gets to take a new height before the panel checks for cut-off content. */
export const CUT_CHECK_MS = 300;

/** Two heights taking turns, each change within this long of the last, is a layout loop. */
export const FLIP_MS = 1000;

/** True when the body's content is taller than the space it has (more than a rounding pixel). */
export function isCut(body: HTMLElement): boolean {
  return body.scrollHeight > body.clientHeight + 1;
}

/**
 * The window follows the content's height: after each render, and again whenever anything inside
 * the panel changes size or content on its own (results arriving, a version chosen, fonts loading,
 * text wrapping), not only when the panel's own parts change size: the body keeps its size while
 * its content grows.
 *
 * Scrolling is on whenever the content is taller than the window can be (`maxHeight`), and
 * whenever content is seen cut off after the window had time to take its height (a missed resize
 * event, a window that could not grow): the panel then loses its `fits` class, which is what hides
 * the body's scrollbar.
 *
 * `fits` can change the height itself (it switches scrolling off), so two heights could take turns
 * for ever (A, B, A, B). When they do, the window takes the larger one and the panel stays without
 * `fits`, until the content has another height or the user clicks or types.
 *
 * Returns `forgetCut`, for a new opening or another word's card: it starts without the last one's
 * memory (the cut-off height, and heights taking turns).
 */
export function useFitWindow(
  panel: RefObject<HTMLDivElement | null>,
  maxHeight: number,
  setHeight: (height: number) => Promise<unknown>,
): { forgetCut: () => void } {
  const lastHeight = useRef(0);
  /** The height at which the content was seen cut off (see checkCut). */
  const cutAt = useRef<number | null>(null);
  const cutTimer = useRef<number | undefined>(undefined);
  /** The last few different heights, to see two of them taking turns. */
  const trail = useRef<{ h: number; at: number }[]>([]);
  /** The two heights that were taking turns: while the content has one of them, nothing changes. */
  const held = useRef<readonly [number, number] | null>(null);

  const send = (h: number) => void setHeight(h).catch(() => {});

  const release = () => {
    trail.current = [];
    held.current = null;
  };

  /** Notes a measured height; returns the one to use instead while two heights take turns. */
  const steady = (h: number): number | null => {
    if (held.current && !held.current.includes(h)) release();
    const last = trail.current.at(-1);
    if (!held.current && last?.h !== h) {
      const now = Date.now();
      const recent = last && now - last.at <= FLIP_MS ? trail.current : [];
      trail.current = [...recent, { h, at: now }].slice(-4);
      const [a, b, c, d] = trail.current;
      if (d && a.h === c.h && b.h === d.h) held.current = [c.h, d.h];
    }
    return held.current && Math.max(...held.current);
  };

  const fit = () => {
    if (!panel.current) return;
    const measured = wantedHeight(panel.current);
    const larger = steady(measured);
    const h = larger ?? measured;
    // Scroll only when the window can't grow any more, never hide the scrollbar at a height that
    // was seen cutting the content (see checkCut), and stay put while two heights take turns.
    panel.current.classList.toggle("fits", larger === null && h <= maxHeight && h !== cutAt.current);
    // Sent even when unchanged here: the window may have been sized meanwhile (a word's card
    // opens at its own starting height). The core skips a size it already has.
    lastHeight.current = h;
    send(h);
    window.clearTimeout(cutTimer.current);
    cutTimer.current = window.setTimeout(checkCut, CUT_CHECK_MS);
  };

  // Safety net: once the window has had time to take its size, content that is still cut off
  // must scroll, whatever the measurement said. The height is sent again too, in case the window
  // never got it.
  const checkCut = () => {
    const p = panel.current;
    const body = p?.querySelector<HTMLElement>(".panel-body");
    if (!p || !body || !p.classList.contains("fits")) return;
    if (!isCut(body)) return;
    const h = wantedHeight(p);
    if (h !== lastHeight.current) return fit(); // the content changed unnoticed: measure again
    cutAt.current = h;
    p.classList.remove("fits");
    send(h);
  };

  useLayoutEffect(fit);
  useEffect(() => {
    const p = panel.current;
    if (!p) return;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (ro) {
      for (const part of Array.from(p.children)) ro.observe(part);
      for (const part of Array.from(p.querySelectorAll(".panel-body > *"))) ro.observe(part);
    }
    // Content can change without the component rendering (a tool's own state): fit then too.
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(fit);
    mo?.observe(p, { childList: true, subtree: true, characterData: true });
    // What the user does may well bring an earlier height back: that is no loop.
    const acts = ["click", "keydown", "input"] as const;
    for (const type of acts) p.addEventListener(type, release, true);
    return () => {
      for (const type of acts) p.removeEventListener(type, release, true);
      ro?.disconnect();
      mo?.disconnect();
    };
  });
  useEffect(() => () => window.clearTimeout(cutTimer.current), []);

  return {
    forgetCut: () => {
      cutAt.current = null;
      release();
    },
  };
}
