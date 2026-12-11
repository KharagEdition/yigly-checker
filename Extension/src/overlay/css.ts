// Styles of the in-page overlay (pill, underlines, card). They live inside a closed shadow root, so
// the page's CSS cannot reach them. Sizes are px, not rem, so the page's root font size cannot
// change them. Tokens and rules copied from Desktop/src/styles.css; colours per docs/design/COLORS.md
// (plan §17 decision 7: red for mistakes, blue for style, no purple).

export const OVERLAY_CSS = `
:host { all: initial; }
.root {
  --bg: #ffffff; --fg: #111418; --muted: #5f6670; --line: #e3e6ea; --soft: #f6f7f9;
  --accent: #111418; --accent-fg: #ffffff; --del: #d93025; --ins: #1e8e3e;
  --found: #d93025; --good: #1e8e3e; --style: #1155cc;
  /* The bundled font's random family name once loaded (overlay/font.ts); a system font before. */
  --yigly-bo-face: "Noto Serif Tibetan";
  position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;
  /* docs/design/TIBETAN-TYPOGRAPHY.md §1: the Tibetan face before system-ui (Chrome's system-ui
     fallback draws Tibetan in a tiny face), Microsoft Himalaya last. */
  font-family: "Segoe UI Variable Text", "Segoe UI", var(--yigly-bo-face), system-ui, -apple-system, "Noto Serif Tibetan", "Microsoft Himalaya", sans-serif;
  font-size: 14px; line-height: 1.4; color: var(--fg);
}
/* A Tibetan interface (§3, §4): line height 1.7 for text, 1.45 for one-line controls, nothing under
   14 px, no tracking or capitals, 2 px more room under button text, links underlined below the stacks. */
.root:lang(bo) { line-height: 1.7; }
.root:lang(bo) .btn, .root:lang(bo) .chip-btn, .root:lang(bo) .tab, .root:lang(bo) .link, .root:lang(bo) .lang-row { line-height: 1.45; }
.root:lang(bo) .note, .root:lang(bo) .why, .root:lang(bo) .link, .root:lang(bo) .small, .root:lang(bo) .chip, .root:lang(bo) .chip-btn,
.root:lang(bo) .tab, .root:lang(bo) .field, .root:lang(bo) .notice, .root:lang(bo) .lang-row, .root:lang(bo) .lang-none, .root:lang(bo) .card-head .basic { font-size: 14px; }
.root:lang(bo) .chip { letter-spacing: 0; text-transform: none; }
.root:lang(bo) .btn { padding: 5px 12px 7px; }
.root:lang(bo) .link { text-underline-offset: 0.62em; }
/* Follows the page's background, not the system setting (plan §9; overlay/theme.ts). */
.root.dark {
  --bg: #17191d; --fg: #eceef1; --muted: #9aa1ab; --line: #2c3036; --soft: #1f2227;
  --accent: #eceef1; --accent-fg: #111418; --del: #f28b82; --ins: #81c995;
  --found: #f28b82; --good: #81c995; --style: #8ab4f8;
}
* { box-sizing: border-box; }
button { font: inherit; color: inherit; cursor: pointer; }
button:disabled { opacity: 0.5; cursor: default; }
/* Tibetan inside English UI (§2, §3): same size as the Latin text (scale 1.0), at least 14 px, line 1.7. */
.bo { font-family: var(--yigly-bo-face), "Noto Serif Tibetan", "Jomolhari", "Microsoft Himalaya", serif; font-size: max(1em, 14px); line-height: 1.7; letter-spacing: 0; }
.muted { color: var(--muted); }

.mark { position: fixed; height: 2px; border-radius: 1px; opacity: 0.9; background: var(--found); pointer-events: none; }
.mark-style { background: var(--style); }
/* The basic check (local rules, no AI): a dashed line, so it never looks like a full check's result. */
.mark-basic { --mark: var(--found); background: repeating-linear-gradient(90deg, var(--mark) 0 4px, transparent 4px 7px); opacity: 0.75; }
.mark-basic.mark-style { --mark: var(--style); }

.pill {
  position: fixed; width: 30px; height: 30px; display: grid; place-items: center; padding: 0;
  border: 2px solid var(--accent); border-radius: 50%; background: var(--bg);
  box-shadow: 0 1px 4px rgba(0,0,0,0.25); pointer-events: auto; user-select: none;
}
.pill:hover, .pill.open { box-shadow: 0 0 0 3px var(--soft), 0 1px 4px rgba(0,0,0,0.25); }
.pill-y { font-weight: 800; font-size: 15px; line-height: 1; color: var(--fg); }
.pill-found { border-color: var(--found); }
.pill-badge {
  position: absolute; top: -6px; right: -8px; min-width: 16px; height: 16px; padding: 0 4px;
  border-radius: 999px; background: var(--found); color: #fff; font-size: 10px; font-weight: 700;
  line-height: 16px; text-align: center;
}
.pill-all_good .pill-badge { background: var(--good); }
.pill-error .pill-badge, .pill-signed_out .pill-badge { background: #888; }
.pill-checking { border-color: var(--line); border-top-color: var(--fg); animation: spin 0.8s linear infinite; }
.pill-checking .pill-y { animation: spin 0.8s linear infinite reverse; }
@keyframes spin { to { transform: rotate(360deg); } }

.panel {
  position: fixed; width: 380px; max-height: 480px; display: flex; flex-direction: column;
  background: var(--bg); border: 1px solid var(--line); border-radius: 12px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.18); overflow: hidden; pointer-events: auto;
}
.panel-head { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 14px; border-bottom: 1px solid var(--line); font-weight: 600; }
.panel-head .icon { margin-left: auto; font-size: 20px; line-height: 1; background: none; border: none; padding: 2px 6px; border-radius: 6px; }
.panel-body { overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.panel-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-top: 1px solid var(--line); }
.empty { padding: 12px 4px; text-align: center; margin: 0; }
.note { margin: 0; padding: 6px 8px; background: var(--soft); border-radius: 8px; font-size: 12px; }
.card { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
.card-head { margin-bottom: 4px; display: flex; gap: 8px; align-items: baseline; }
.card-head .basic { font-size: 11px; margin-left: auto; }
.chip { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
.diff { margin: 0 0 6px; font-size: 15px; }
.diff del { color: var(--del); text-decoration: line-through; }
.diff del.bo { text-decoration: none; }
.diff ins { color: var(--ins); text-decoration: none; font-weight: 600; }
.diff .flag { text-decoration: underline dotted var(--style); text-underline-offset: 3px; }
.chip-possible { color: var(--style); }
.why { margin: 0 0 8px; color: var(--muted); font-size: 12.5px; }
.why.bo { font-size: 14px; }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.btn { border: 1px solid var(--line); background: var(--bg); border-radius: 8px; padding: 6px 12px; }
.btn.pri { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
.link { background: none; border: none; padding: 0; text-decoration: underline; text-underline-offset: 2px; color: var(--muted); font-size: 12px; }
a.link { cursor: pointer; }
.right { margin-left: auto; }
.card > .row + .row, .card > .row + .offer { margin-top: 6px; }
.offer { margin-top: 8px; padding: 8px; background: var(--soft); border-radius: 8px; }
.note.added { display: flex; align-items: center; gap: 4px; margin-top: 8px; }
.small { font-size: 12px; margin: 0; }

/* Tabs, Rewrite / Translate, feedback (Desktop styles.css) */
.tabs { display: flex; gap: 2px; margin-left: 8px; font-weight: 400; }
/* A tab name never breaks inside itself (TIBETAN-TYPOGRAPHY.md §4: let it wrap, no mid-word break).
   The Tibetan names do not fit one row of the 380 px header: they wrap to a second row as whole
   names instead of each name breaking at its tsheg onto two lines (the same height as before).
   The English row is unchanged and stays one line. */
.tab { border: none; background: none; padding: 4px 8px; border-radius: 6px; color: var(--muted); font-size: 13px; white-space: nowrap; }
.root:lang(bo) .tabs { flex-wrap: wrap; min-width: 0; }
.tab[aria-selected="true"] { background: var(--soft); color: var(--fg); font-weight: 600; }
/* "Beta" before an AI tool's intro (overlay/Beta.tsx): small, quiet, existing tokens only. */
.beta { display: inline-block; margin-right: 4px; padding: 0 5px; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); font-size: 10px; font-weight: 600; line-height: 14px; vertical-align: 1px; }
.root:lang(bo) .beta { font-size: 14px; line-height: 1.45; vertical-align: baseline; }
.stack { display: flex; flex-direction: column; gap: 8px; }
.stack > p { margin: 0; }
.opts { display: flex; flex-wrap: wrap; gap: 6px; }
.chip-btn { border: 1px solid var(--line); background: var(--bg); border-radius: 999px; padding: 4px 10px; font-size: 12.5px; }
.chip-btn[aria-pressed="true"] { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
.version { text-align: left; white-space: pre-wrap; border: 1px solid var(--line); background: var(--bg); border-radius: 10px; padding: 8px 10px; font-size: 13.5px; }
.version[aria-pressed="true"] { border-color: var(--fg); box-shadow: inset 0 0 0 1px var(--fg); }
.icon { background: none; border: none; padding: 2px 4px; border-radius: 6px; font-size: 15px; }
.icon[aria-pressed="true"] { background: var(--soft); }
.thumbs { display: inline-flex; gap: 2px; margin-left: auto; }
.sheet { display: flex; flex-direction: column; gap: 8px; }
.sheet h2 { font-size: 14px; margin: 0; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.field textarea { font: inherit; font-size: 13px; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; resize: vertical; }
.notice { font-size: 12px; margin: 0; }
.lang-search { font: inherit; font-size: 13px; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; width: 100%; box-sizing: border-box; }
.lang-list { list-style: none; margin: 0; padding: 0; max-height: 160px; overflow-y: auto; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); }
.lang-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; text-align: left; border: none; background: none; padding: 6px 10px; font-size: 13px; color: var(--fg); }
.lang-row:hover, .lang-row:focus-visible { background: var(--soft); }
.lang-row[aria-selected="true"] { font-weight: 600; }
.lang-native { text-align: right; color: var(--muted, var(--fg)); font-size: 12.5px; }
.lang-native.bo { font-size: 15px; line-height: 1.45; }
.lang-none { padding: 8px 10px; font-size: 12.5px; }

/* Selection assist (docs/engineering/SELECTION-ASSIST.md §1): button, highlight, popup */
.sel-btn {
  position: fixed; width: 24px; height: 24px; display: grid; place-items: center; padding: 0;
  border: 2px solid var(--accent); border-radius: 50%; background: var(--bg);
  box-shadow: 0 1px 4px rgba(0,0,0,0.25); pointer-events: auto; user-select: none;
}
.sel-btn .pill-y { font-size: 12px; }
.sel-btn:hover, .sel-btn:focus-visible { box-shadow: 0 0 0 3px var(--soft), 0 1px 4px rgba(0,0,0,0.25); }
.sel-crown { position: absolute; top: -9px; right: -7px; font-size: 10px; line-height: 1; }
.sel-hl { position: fixed; background: rgba(255, 200, 40, 0.28); border-radius: 2px; pointer-events: none; }
.root.dark .sel-hl { background: rgba(255, 210, 80, 0.22); }
.sel-pop { max-height: 400px; }
.sel-pop .tabs { margin-left: 4px; }
.sel-pop .tab:disabled { opacity: 0.45; }
.upgrade .row { justify-content: center; }
.applied { font-weight: 600; }
.stale { justify-content: space-between; }
`;
