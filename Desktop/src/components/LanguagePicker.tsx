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
      <div className="opts" role="group" aria-label="Suggested languages">
        {chips.map((code) => (
          <button key={code} type="button" className="chip-btn" aria-pressed={picked === code} disabled={disabled} onClick={() => pick(code)}>
            {languageName(code)}
          </button>
        ))}
      </div>
      <input
        ref={input}
        type="search"
        className="lang-search"
        role="combobox"
        aria-expanded={open}
        aria-controls="lang-list"
        aria-label="Search languages"
        placeholder={`Search ${ALL_LANGUAGES.length} languages…`}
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
        <ul id="lang-list" className="lang-list" role="listbox" aria-label="Languages" onMouseDown={(e) => e.preventDefault()}>
          {matches.length === 0 && <li className="lang-none muted">No language found</li>}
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
