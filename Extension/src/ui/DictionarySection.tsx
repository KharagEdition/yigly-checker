// "Your dictionary" on the options page (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.4): search,
// add a word by typing (with the reason when it is refused), remove one, and the count n / limit (the
// account's plan limit, from the stored copy; it can read e.g. 120 / 100 after the plan went down).
// The list is read from storage.local; every change goes through the worker (src/bg/dictionary.ts).

import { useEffect, useState } from "preact/hooks";
import { applyListOps, DICTIONARY_LIMITS, validateWord } from "../../../shared/basic-check/dictionary";
import { isTibetan } from "../core/labels";
import { problemText, type DictionaryAccess, type DictionaryProblem } from "../dictionary";
import { num, t } from "../i18n";

/** Why `raw` cannot be added to `words` (at most `limit`) here, before asking the worker; null when it can. */
export function localProblem(words: readonly string[], raw: string, limit: number): DictionaryProblem | null {
  const check = validateWord(raw);
  if (!check.ok) return check.problem;
  return applyListOps(words, { add: [check.word] }, limit).rejected[0]?.problem ?? null;
}

/** The words that contain `query` (any case), in the list's order. */
export function searchWords(words: readonly string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  return q ? words.filter((w) => w.toLowerCase().includes(q)) : [...words];
}

export function DictionarySection({ access }: { access: DictionaryAccess }) {
  const [words, setWords] = useState<string[] | null>(null);
  const [limit, setLimit] = useState<number>(DICTIONARY_LIMITS.defaultMaxWords);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<DictionaryProblem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const show = (v: { words: string[]; limit: number }) => {
      setWords(v.words);
      setLimit(v.limit);
    };
    void access.reader.get().then(show, () => setWords([]));
    const stop = access.reader.watch(show);
    access.sync();
    return stop;
  }, []);

  const list = words ?? [];
  const shown = searchWords(list, query);

  const add = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    const local = localProblem(list, draft, limit);
    if (local) {
      setProblem(local);
      return;
    }
    setBusy(true);
    const res = await access.add(draft);
    setBusy(false);
    if (!res.ok) {
      setProblem(res.problem);
      return;
    }
    setDraft("");
    setProblem(null);
  };

  return (
    <section class="dictionary" aria-busy={words === null}>
      <h2>
        {t("dict.title")} <small class="muted count">{t("dict.count", { n: num(list.length), max: num(limit) })}</small>
      </h2>
      <p class="muted">{t("dict.blurb")}</p>
      <form class="add-word" onSubmit={(e) => void add(e)}>
        <label class="field">
          <span>{t("dict.addLabel")}</span>
          <input
            type="text"
            value={draft}
            placeholder={t("dict.addPlaceholder")}
            aria-invalid={problem !== null}
            spellcheck={false}
            autocomplete="off"
            maxLength={100}
            onInput={(e) => {
              setDraft((e.currentTarget as HTMLInputElement).value);
              setProblem(null);
            }}
          />
        </label>
        <button type="submit" disabled={busy}>
          {t("dict.addButton")}
        </button>
        {problem ? (
          <p class="error" role="alert">
            {problemText(problem, limit)}
          </p>
        ) : null}
      </form>
      {list.length > 0 ? (
        <label class="field search-words">
          <span>{t("dict.search")}</span>
          <input type="search" value={query} spellcheck={false} autocomplete="off" onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
        </label>
      ) : null}
      {list.length === 0 ? (
        <p class="muted">{t("dict.none")}</p>
      ) : shown.length === 0 ? (
        <p class="muted">{t("dict.noMatch")}</p>
      ) : (
        <ul class="sites words">
          {shown.map((word) => (
            <li key={word}>
              <span class={isTibetan(word) ? "bo" : ""}>{word}</span>
              <button type="button" aria-label={t("dict.removeAria", { word })} onClick={() => void access.remove(word)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
