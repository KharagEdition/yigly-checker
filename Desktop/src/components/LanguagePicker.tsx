// The Translate tab's language choice, in the card and in the selection popup: the suggested
// languages as chips (and the chosen one, if it is not among them), and under them a search over
// all of them. Choosing translates at once and closes the list.
//
// The search needs the keyboard, which neither window ever takes (the app being written in keeps
// its caret and selection). `onKeyboard(true)` asks the core to let the window have it while the
// field is focused; `onKeyboard(false)` gives it back (the core brings the app back to the front).
// Clicking through the list needs no keyboard at all.

import { useEffect, useRef, useState } from "react";
import { ALL_LANGUAGES, filterLanguages, languageName, SUGGESTED } from "../lib/languages";
import { type Locale, useT } from "../lib/i18n";

/** A chip's name: in a Tibetan UI, Tibetan and English in Tibetan (as the website's Write tab); others in English. */
export function chipName(code: string, locale: Locale): string {
  if (locale === "bo" && code === "tibetan") return "བོད་ཡིག";
  if (locale === "bo" && code === "english") return "དབྱིན་ཡིག";
  return languageName(code);
}

export function LanguagePicker({
  picked,
  disabled,
  onPick,
  onKeyboard,
}: {
  /** The language shown as chosen (the code). */
  picked: string | null;
  disabled?: boolean;
  onPick: (code: string) => void;
  onKeyboard: (on: boolean) => Promise<void> | void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const typing = useRef(false);

  const keyboard = (on: boolean) => {
    if (typing.current === on) return;
    typing.current = on;
    try {
      void Promise.resolve(onKeyboard(on)).then(
        // The window has the keyboard now: the field takes it.
        () => on && typing.current && input.current?.focus(),
        () => {},
      );
    } catch {
      /* no core (a test page): the field still works with the mouse */
    }
  };
  // Closing the window or the tab with the field focused gives the keyboard back.
  useEffect(
    () => () => {
      if (typing.current) {
        typing.current = false;
        void Promise.resolve(onKeyboard(false)).catch(() => {});
      }
    },
    [],
  );

  const chips = picked && !SUGGESTED.includes(picked) ? [...SUGGESTED, picked] : SUGGESTED;
  const matches = filterLanguages(query);

  const done = () => {
    setQuery("");
    setOpen(false);
    input.current?.blur();
  };
  const pick = (code: string) => {
    done();
    onPick(code);
  };

  return (
    <div className="stack lang-picker">
      <div className="opts" role="group" aria-label={t("lang.suggested")}>
        {chips.map((code) => (
          <button key={code} type="button" className="chip-btn" aria-pressed={picked === code} disabled={disabled} onClick={() => pick(code)}>
            {chipName(code, t.locale)}
          </button>
        ))}
      </div>
      <p className="muted lang-count">{t("lang.count", { n: t.num(ALL_LANGUAGES.length) })}</p>
      <input
        ref={input}
        type="search"
        className="lang-search"
        role="combobox"
        aria-expanded={open}
        aria-controls="lang-list"
        aria-label={t("lang.search")}
        placeholder={t("lang.searchPlaceholder", { n: t.num(ALL_LANGUAGES.length) })}
        autoComplete="off"
        spellCheck={false}
        value={query}
        disabled={disabled}
        onFocus={() => {
          setOpen(true);
          keyboard(true);
        }}
        onBlur={() => {
          setOpen(false);
          keyboard(false);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            done();
          } else if (e.key === "Enter" && matches.length > 0) {
            e.preventDefault();
            pick(matches[0].code);
          }
        }}
      />
      {open && (
        // Mouse down on a row must not blur the field before the click lands.
        <ul id="lang-list" className="lang-list" role="listbox" aria-label={t("lang.list")} onMouseDown={(e) => e.preventDefault()}>
          {matches.length === 0 && <li className="lang-none muted">{t("lang.none")}</li>}
          {matches.map((l) => (
            <li key={l.code} role="option" aria-selected={picked === l.code} className="lang-row" onClick={() => pick(l.code)}>
              <span>{l.name}</span>
              <span className={`lang-native${l.code === "tibetan" ? " bo" : ""}`} dir={l.rtl ? "rtl" : undefined} lang={l.code === "tibetan" ? "bo" : undefined}>
                {l.nativeName}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
