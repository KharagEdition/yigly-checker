// The Translate tab's language choice, in the card and in the selection popup: the suggested
// languages as chips and, under them, a search field with a scrollable list of every language
// (Website and Desktop have the same). Picking one translates at once, closes the list and shows
// that language as the selected chip (added to the chips when it is not one of them).
//
// Typing in the field: key and input events stop here so the page's own shortcuts do not react
// (as in FeedbackForm; this is not isolation, see there). Clicking the field is the one press that
// moves focus into the overlay (keepFocus lets inputs through); the list rows and chips keep the
// page's focus and selection as before.

import { useRef, useState } from "preact/hooks";
import { filterLanguages, findLanguage, labelKey, LANGUAGES, SUGGESTED, type Language } from "../core/languages";
import { isTibetan } from "../core/labels";
import { t, type MessageKey } from "../i18n";

const stop = (e: Event) => e.stopPropagation();

/** A language's name for a chip: the UI language's own word where there is one, else the English name. */
export function languageLabel(code: string): string {
  const key = labelKey(code);
  return key ? t(key as MessageKey) : (findLanguage(code)?.name ?? code);
}

export function LanguagePicker({ value, disabled, onPick }: { value: string | null; disabled?: boolean; onPick: (code: string, e: MouseEvent | KeyboardEvent) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // The language the tab started with (the user's default) stays among the chips after another is picked.
  const first = useRef<string | null>(null);
  if (first.current === null && value) first.current = value;

  const chips = [...SUGGESTED];
  for (const c of [first.current, value]) if (c && !chips.includes(c)) chips.push(c);

  const matches = open ? filterLanguages(query) : [];
  const pick = (code: string, e: MouseEvent | KeyboardEvent) => {
    setOpen(false);
    setQuery("");
    onPick(code, e);
  };

  return (
    <div class="stack" onKeyDown={stop} onKeyUp={stop} onKeyPress={stop} onInput={stop} onBeforeInput={stop} onPaste={stop}>
      <div class="opts" role="group" aria-label={t("lang.suggested")}>
        {chips.map((code) => (
          <button key={code} type="button" class="chip-btn" aria-pressed={value === code} disabled={disabled} onClick={(e) => pick(code, e)}>
            {languageLabel(code)}
          </button>
        ))}
      </div>
      <p class="muted small lang-count">{t("lang.countBeta", { n: LANGUAGES.length })}</p>
      <input
        class="lang-search"
        type="search"
        autocomplete="off"
        spellcheck={false}
        aria-expanded={open}
        aria-controls="yigly-lang-list"
        aria-haspopup="listbox"
        aria-label={t("lang.search", { n: LANGUAGES.length })}
        placeholder={t("lang.search", { n: LANGUAGES.length })}
        disabled={disabled}
        value={query}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onInput={(e) => {
          e.stopPropagation();
          setQuery((e.currentTarget as HTMLInputElement).value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(false);
          } else if (e.key === "Enter" && matches[0]) {
            e.preventDefault();
            pick(matches[0].code, e);
          }
        }}
      />
      {open ? (
        <ul class="lang-list" id="yigly-lang-list" role="listbox" aria-label={t("lang.listAria")}>
          {matches.length === 0 ? <li class="lang-none muted">{t("lang.none")}</li> : null}
          {matches.map((l) => (
            <LanguageRow key={l.code} l={l} selected={value === l.code} onPick={pick} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function LanguageRow({ l, selected, onPick }: { l: Language; selected: boolean; onPick: (code: string, e: MouseEvent) => void }) {
  const native = l.nativeName;
  return (
    <li role="presentation">
      <button type="button" role="option" class="lang-row" aria-selected={selected} onClick={(e) => onPick(l.code, e)}>
        <span class="lang-name">{l.name}</span>
        <span class={isTibetan(native) ? "lang-native bo" : "lang-native"} dir={l.rtl ? "rtl" : undefined} lang={isTibetan(native) ? "bo" : undefined}>
          {native}
        </span>
      </button>
    </li>
  );
}
