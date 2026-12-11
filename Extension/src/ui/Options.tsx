// Options page (plan §4 step 8, §7.5): UI language, translate-to language, "Check while I type",
// "Close when I click outside" (selection assist),
// the personal dictionary, the sites the user turned off, the built-in never-check list (read-only),
// privacy: the account's "Help improve Yigly" switch (signed in only) and links.

import { useEffect, useState } from "preact/hooks";
import { LANGUAGES } from "../core/languages";
import { languageLabel } from "../overlay/LanguagePicker";
import { t, type MessageKey } from "../i18n";
import { BUILT_IN_SITES, type BlockReason } from "../policy/sites";
import { normalizeHost, withSite, type Settings, type SettingsStore, type UiLang } from "../settings";
import type { DictionaryAccess } from "../dictionary";
import { VersionLine } from "./version";
import { DictionarySection } from "./DictionarySection";
import { ResearchSection } from "./ResearchSection";
import type { Ask } from "./ask";

export const SUPPORT_MAIL = "mailto:support@kharagedition.com?subject=Yigly%20browser%20extension%3A%20a%20site%20that%20doesn%27t%20work";

const REASON_ORDER: BlockReason[] = ["payment", "password", "signin", "health", "government", "yigly", "unsupported"];

export function builtInByReason(): { reason: BlockReason; hosts: string[] }[] {
  return REASON_ORDER.map((reason) => ({ reason, hosts: BUILT_IN_SITES.filter(([, r]) => r === reason).map(([h]) => h) }));
}

export function Options({
  settings: store,
  onLangChange,
  dictionary,
  ask,
}: {
  settings: SettingsStore;
  onLangChange?: (lang: UiLang) => void;
  dictionary?: DictionaryAccess;
  /** The worker, for the account's "Help improve Yigly" choice (shown only when signed in). */
  ask?: Ask;
}) {
  const [s, setS] = useState<Settings | null>(null);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    void store.get().then(setS);
    return store.watch(setS);
  }, []);

  if (!s) return <main class="options" aria-busy="true" />;

  const change = async (fn: (cur: Settings) => Settings) => {
    const next = await store.update(fn);
    setS(next);
    return next;
  };

  const addSite = async (e: Event) => {
    e.preventDefault();
    const host = normalizeHost(draft);
    if (!host) {
      setInvalid(true);
      return;
    }
    await change((cur) => withSite(cur, host, true));
    setDraft("");
    setInvalid(false);
  };

  return (
    <main class="options">
      <h1>{t("options.title")}</h1>

      <section>
        <label class="field">
          <span>{t("options.language")}</span>
          <select
            value={s.uiLang}
            onChange={async (e) => {
              const lang = (e.currentTarget as HTMLSelectElement).value as UiLang;
              await change((cur) => ({ ...cur, uiLang: lang }));
              onLangChange?.(lang);
            }}
          >
            <option value="auto">{t("options.language.auto")}</option>
            <option value="en">English</option>
            <option value="bo">བོད་ཡིག</option>
          </select>
        </label>
        <label class="field">
          <span>{t("options.translateTo")}</span>
          <select
            aria-describedby="translate-count"
            value={s.translateTo ?? ""}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value;
              void change((cur) => ({ ...cur, translateTo: v || null }));
            }}
          >
            <option value="">{t("options.translateTo.auto")}</option>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {languageLabel(l.code)}
              </option>
            ))}
          </select>
        </label>
        <small id="translate-count" class="muted field-note">
          {t("lang.countBeta", { n: LANGUAGES.length })}
        </small>
      </section>

      <section>
        <h2>{t("options.checking")}</h2>
        <label class="toggle">
          <input type="checkbox" role="switch" checked={s.paused} onChange={(e) => void change((cur) => ({ ...cur, paused: (e.currentTarget as HTMLInputElement).checked }))} />
          <span>{t("popup.pause")}</span>
        </label>
        <label class="toggle">
          <input type="checkbox" role="switch" checked={s.autoCheck} onChange={(e) => void change((cur) => ({ ...cur, autoCheck: (e.currentTarget as HTMLInputElement).checked }))} />
          <span>
            {t("popup.autoCheck")}
            <small class="muted">{t("popup.autoCheckHint")}</small>
          </span>
        </label>
        <label class="toggle">
          <input type="checkbox" role="switch" checked={s.basicCheck} onChange={(e) => void change((cur) => ({ ...cur, basicCheck: (e.currentTarget as HTMLInputElement).checked }))} />
          <span>
            {t("popup.basicCheck")}
            <small class="muted">{t("popup.basicCheckHint")}</small>
          </span>
        </label>
      </section>

      <section>
        <h2>{t("options.selection")}</h2>
        <label class="toggle">
          <input
            type="checkbox"
            role="switch"
            checked={s.closeSelectionPopupOnOutsideClick}
            onChange={(e) => {
              // Read now: currentTarget is gone once the event has finished.
              const on = (e.currentTarget as HTMLInputElement).checked;
              void change((cur) => ({ ...cur, closeSelectionPopupOnOutsideClick: on }));
            }}
          />
          <span>
            {t("options.closeOnOutsideClick")}
            <small class="muted">{t("options.closeOnOutsideClickHint")}</small>
          </span>
        </label>
      </section>

      {dictionary ? <DictionarySection access={dictionary} /> : null}

      <section>
        <h2>{t("options.offSites")}</h2>
        {s.offSites.length === 0 ? (
          <p class="muted">{t("options.offSites.none")}</p>
        ) : (
          <ul class="sites">
            {s.offSites.map((host) => (
              <li key={host}>
                <span>{host}</span>
                <button type="button" aria-label={t("options.removeAria", { host })} onClick={() => void change((cur) => withSite(cur, host, false))}>
                  {t("options.remove")}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form class="add-site" onSubmit={(e) => void addSite(e)}>
          <label class="field">
            <span>{t("options.addSite")}</span>
            <input
              type="text"
              value={draft}
              placeholder={t("options.addSite.placeholder")}
              aria-invalid={invalid}
              spellcheck={false}
              autocomplete="off"
              onInput={(e) => {
                setDraft((e.currentTarget as HTMLInputElement).value);
                setInvalid(false);
              }}
            />
          </label>
          <button type="submit">{t("options.add")}</button>
          {invalid ? (
            <p class="error" role="alert">
              {t("options.addSite.invalid")}
            </p>
          ) : null}
        </form>
      </section>

      <section>
        <h2>{t("options.builtIn")}</h2>
        <p class="muted">{t("options.builtIn.blurb")}</p>
        {builtInByReason().map(({ reason, hosts }) => (
          <details key={reason}>
            <summary>{t(`reason.${reason}` as MessageKey)}</summary>
            <ul class="hosts">
              {hosts.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </details>
        ))}
      </section>

      <section>
        <h2>{t("options.privacy")}</h2>
        {ask ? <ResearchSection ask={ask} /> : null}
        <p>
          <a href={`${__YIGLY_WEBSITE__}/privacy`} target="_blank" rel="noopener noreferrer">
            {t("options.privacyPolicy")}
          </a>
        </p>
        <p>
          <a href={SUPPORT_MAIL}>{t("options.reportSite")}</a>
        </p>
      </section>
      <VersionLine />
    </main>
  );
}
