# Website + extension: Tibetan layout audit (2026-11-30)

Tashi: English looks good, Tibetan is uneasy to read: cramped line spacing, labels crowding inputs and
pills, small grey hints, characters much bigger, and some English left in Tibetan mode. The rule that
fixes it for every app is `docs/design/TIBETAN-TYPOGRAPHY.md` (shared with the desktop session).

How it was checked: `npm run dev` (dummy Firebase, API pointed at the local mock) for the public pages,
and a new harness `Web/landing/e2e/tibetan-layout/` for the signed-in pages (profile, editor) with a
fake user. English and Tibetan, 1280 px and 390 px, light theme. A page script listed every Tibetan
text node with its font size and line height, every control whose text overflowed, and every Latin
word left in Tibetan mode. Before/after screenshots: `docs/design/screenshots/tibetan-layout/`.

## Root causes

1. **Line height never reached the text.** `globals.css` set `line-height: 1.7` on the Tibetan body,
   but every Tailwind `text-*` utility sets its own (1.33–1.43; 1.0–1.11 on headings), so stacks of
   one line touched the next (home hero, section titles, nav, buttons, pricing).
2. **12 px and smaller Tibetan** (`text-xs`, `text-[10px]`, `text-[11px]`): vowel signs become dots.
3. **Profile/editor/feedback CSS** raised Tibetan font sizes by hand (`:root[lang="bo"] …`) but kept the
   English line heights (1.2–1.5) and paddings, so labels sat on their inputs and pills.
4. **The editor's font stack had no Tibetan font** (`var(--font-ui), system-ui, sans-serif`): Tibetan
   fell back to the system font (Windows: Microsoft Himalaya, very small), so the editor was set to 19 px
   in Tibetan, which made the Latin text next to it (plan, numbers, "Untitled document") huge.
5. **`.pf button { font: inherit }`** beat `.pf-btn` / `.pf-chip`, so their sizes never applied.

## Fixes (tokens, not per-component hacks)

- `Web/landing/src/app/typography.css`: `--ui-fs-*`, `--ui-lh*`, `--ui-control-min-h`,
  `--ui-chip-min-h`, `--ui-label-gap`, `--ui-caps-*`, `--ui-tab-pad-x` with English values on `:root`
  and Tibetan values on `[lang="bo"]`; under `[lang="bo"]` it also redefines Tailwind's `--text-*`,
  `--text-*--line-height`, `--leading-*` and `--tracking-*`, so every utility gets Tibetan sizes.
  `<html lang>` was already `bo` in Tibetan mode (LocaleProvider); the language toggle's Tibetan
  button carries `lang="bo"` itself.
- Profile, editor and feedback CSS use the tokens; their `[lang="bo"]` rules are gone. English values
  are the old ones, so English is unchanged (profile page height 2525 → 2526 px; buttons and chips in
  the profile now use their intended 14 px instead of an inherited 15 px).
- Editor/profile font stacks: Latin face, then Noto Serif Tibetan.
- Side-panel tabs: 15 px and narrower padding in Tibetan so all tabs fit 400 px.

## Leftover English found and fixed

| Where | Was | Now |
|---|---|---|
| Profile, editor | "Report a problem" and the whole feedback form | Tibetan (Android/desktop drafts reused) |
| Profile → Translate to | "Tibetan" (English language names) | each language's own name in Tibetan mode (བོད་སྐད་, Français); English name as the small second line in the editor's pickers |
| Profile badge, pricing, hints, editor crown, Humanize panel, feature card badge | "Free", "Starter", "Premium", "Enterprise" | རིན་མེད། འགོ་རྩོམ། མཐོ་རིམ། ཚོགས་པ། (web only, see follow-ups) |
| Profile "member since", plan reset date, docs list | "April 2026", "Dec 1", "05:30 AM" | `སྤྱི་ལོ་ 2026 ཟླ་ 4`, `ཟླ་ 12 ཚེས་ 1`, 24-hour `05:30` (`src/lib/dates.ts`) |
| Editor title + docs list | "Untitled document" (saved with the default of the moment) | the default title shows in the current language |
| Profile → Country | English country names (Intl has few Tibetan names) | 19 country names in messages |
| Delete account page, profile export hint | English | Tibetan (Android drafts reused) |
| /desktop-signin, /extension-signin | quoted "Sign in with your browser" / "Sign in" | the apps' Tibetan button labels |
| Fair-use "AI back at" time | "06:40 PM" | 24-hour in Tibetan |

Left in Latin on purpose: brand names (Yigly Checker, Google, Grammarly, Humanizer, Android, iPhone,
Windows, Mac), "64-bit", emails, "Third-party notices" (links an English licence file; allow-listed as
English by design), "YC" logo.

## New Tibetan strings for native review (all AI drafts)

- Plan names: `plan.free/starter/premium`, `pricing.*.name` → རིན་མེད། འགོ་རྩོམ། མཐོ་རིམ། ཚོགས་པ། and
  the sentences that name a plan (`editor.locked.body`, `editor.humanize.premium`, `editor.sa.premium`,
  `profile.plan.upgrade`, `profile.prefs.voiceHint`, `pricing.*.f1`, `faq.free.a`, `faq.humanizer.a`,
  `login.freeNote`, `tool.premiumFeature`, `tool.premiumBody`, `try.err.limit`).
- `feedback.*` (42 strings; from `Android/.../values-bo/strings_feedback.xml` and desktop `fb.*`).
- `profile.deleteTitle`, `profile.cancel`, `profile.deleteBody`, `profile.exportHint`, `profile.del.*`
  (from Android `values-bo/strings_profile.xml` where it had them).
- `profile.country.*` (19 countries).
- `footer.lastUpdated`: མཐའ་མའི་གསར་བསྒྱུར། {date}
- Date words: `ཟླ་ {m} ཚེས་ {d}`, `སྤྱི་ལོ་ {y} ཟླ་ {m}`.
- Extension: `app.version` པར་གཞི་ {version}, `app.versionBuilt` པར་གཞི་ {version} · {date} ལ་བཟོས།
- Handoff pages: the desktop label ཁྱེད་ཀྱི་དྲ་བཤར་ཆས་ནས་ནང་འཛུལ། and ནང་འཛུལ། in quotes.

## "Last updated"

Website footer: "Last updated 30 Nov 2026" / "མཐའ་མའི་གསར་བསྒྱུར། སྤྱི་ལོ་ 2026 ཟླ་ 11 ཚེས་ 30". The
date is the built commit's (`git log -1 --format=%cI`, or `YIGLY_BUILD_DATE`), injected by
`next.config.ts` as `NEXT_PUBLIC_BUILD_DATE` and shown in UTC; never the visitor's clock.
Extension: Options and popup end with "Version 0.1.0 · built 30 Nov 2026" (same rule, `wxt.config.ts`
→ `__YIGLY_BUILD_DATE__`).

## Not fixed here (follow-ups)

- **Plan names in other apps**: Android, iOS, desktop and the extension still say Free/Starter/Premium
  in Tibetan. Decide once (Tashi) and align.
- **Server error messages** in the editor's error line are English (backend text, e.g. fair-use pause).
- The extension's overlay card/popup Tibetan typography beyond the version line and paragraph line
  height (`Extension/src/ui/pages.css`) should adopt the same tokens.
- The copyright year uses the visitor's clock (harmless).
