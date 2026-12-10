// Settings, opened from the tray: account, apps (per-app off switch), your dictionary, general.
//
// macOS (docs/design/MAC-PARITY.md D7, Desktop/design/mac §9): the same tabs and content in a macOS
// frame: native traffic lights over the page (Rust: TitleBarStyle::Overlay), the window's title is the
// open tab's name, the tabs are a toolbar with icons, ⌘W closes, and the Apps list names each app
// with its bundle id small under it.

import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { type AppBuildInfo, errorText, ipc, useDictionary, useSettings, useView } from "../lib/ipc";
import { countLabel, isTibetanWord, problemText, searchWords } from "../lib/dictionary";
import { buildDateLabel, type Locale, type MessageKey, translate, type UiLanguage, useT } from "../lib/i18n";
import type { ResearchConsent } from "../lib/types";
import { type Allowance, allowanceLeftText, allowanceShare, validAllowance } from "../lib/allowance";

type Tab = "account" | "apps" | "dictionary" | "general";

const TABS: Tab[] = ["account", "apps", "dictionary", "general"];

const TAB_LABEL: Record<Tab, MessageKey> = { account: "set.tab.account", apps: "set.tab.apps", dictionary: "set.tab.dictionary", general: "set.tab.general" };

/** The macOS toolbar's tab icons (Desktop/design/mac/index.html §9). */
function TabIcon({ tab }: { tab: Tab }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      {tab === "account" ? (
        <>
          <circle cx="12" cy="8.5" r="3.6" />
          <path d="M4.8 19.5c1.2-3.6 4-5.3 7.2-5.3s6 1.7 7.2 5.3" />
        </>
      ) : tab === "apps" ? (
        <>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
        </>
      ) : tab === "dictionary" ? (
        <>
          <path d="M5 4.5h10.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2z" />
          <path d="M5 18a2 2 0 0 1 2-2h10.5M9 8.5h5" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6" />
        </>
      )}
    </svg>
  );
}

/** This window, for the macOS frame (title, ⌘W); null outside the app (tests without Tauri). */
function thisWindow() {
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

/** ⌘W (no Shift, Option or Control): the macOS "close window" key. */
export function isCloseWindowKey(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): boolean {
  return e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "w";
}

/** The App language choices; each language is named in itself. */
const UI_LANGUAGES: { value: UiLanguage; label: string | null }[] = [
  { value: "auto", label: null },
  { value: "en", label: "English" },
  { value: "bo", label: "བོད་ཡིག" },
];

/** The backend's plan ids, as the website names them. */
const PLAN_KEYS: Record<string, MessageKey> = { free: "plan.free", starter: "plan.starter", premium: "plan.premium" };

interface Words {
  used?: number;
  limit?: number | null;
  period?: string;
}

/** "Words used today", "Words used this month"… (the plan's period). */
export function wordsUsedLabel(period?: string, locale: Locale = "en"): string {
  return translate(locale, period === "day" ? "set.usedDay" : period === "month" ? "set.usedMonth" : "set.usedPeriod");
}

export function SettingsWindow() {
  const [settings] = useSettings();
  const view = useView();
  const t = useT();
  const [tab, setTab] = useState<Tab>("account");
  const [info, setInfo] = useState<AppBuildInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState<Words | null>(null);
  // The new plans' meter, only when the server sends it; otherwise the words-used line as before.
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const [atLogin, setAtLogin] = useState<boolean | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [research, setResearch] = useState<ResearchConsent | null>(null);

  const signedIn = view?.signedIn ?? false;
  // Plan names are translated; an id the app does not know shows nothing.
  const planKey: MessageKey | undefined = plan === "unlimited" ? "set.unlimited" : PLAN_KEYS[plan ?? ""];

  const mac = t.os === "macos";
  const tabName = t(TAB_LABEL[tab]);

  useEffect(() => {
    ipc.appInfo().then(setInfo).catch(() => {});
    isEnabled().then(setAtLogin).catch(() => setAtLogin(null));
  }, []);

  // macOS: the window is named after the open tab (Mission Control, the Window list, VoiceOver).
  useEffect(() => {
    if (mac) void thisWindow()?.setTitle(tabName).catch(() => {});
  }, [mac, tabName]);

  // macOS: ⌘W closes Settings (it hides, as the close button does: Rust keeps the window).
  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isCloseWindowKey(e)) return;
      e.preventDefault();
      void thisWindow()?.hide().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac]);

  useEffect(() => {
    if (!signedIn) {
      setWords(null);
      setAllowance(null);
      setPlan(null);
      setResearch(null);
      return;
    }
    // Not shown until the account's own choice is known (never a guessed default).
    ipc
      .researchConsent()
      .then((r) => setResearch(r ?? null))
      .catch(() => setResearch(null));
    ipc
      .quota()
      .then((q) => {
        setWords((q.words as Words) ?? null);
        setAllowance(validAllowance(q.allowance));
      })
      .catch(() => {
        setWords(null);
        setAllowance(null);
      });
    // Also brings back the name and email if the app only knew "you".
    ipc
      .account()
      .then((a) => setPlan(a.unlimited ? "unlimited" : (a.plan ?? null)))
      .catch(() => setPlan(null));
  }, [signedIn]);

  const act = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleAtLogin = (on: boolean) =>
    act(async () => {
      await (on ? enable() : disable());
      setAtLogin(await isEnabled());
    });

  // The switch moves at once; the saved answer from the server is what stays.
  const toggleResearch = (on: boolean) =>
    act(async () => {
      const before = research;
      setResearch(research && { ...research, research: on });
      try {
        setResearch(await ipc.setResearchConsent(on));
      } catch (e) {
        setResearch(before);
        throw e;
      }
    });

  if (!settings) return <main className="settings" />;
  const user = settings.user;

  return (
    <main className="settings">
      {mac ? (
        <>
          {/* The traffic lights sit over the title row; both rows drag the window (not the buttons). */}
          <header className="mac-toolbar" data-tauri-drag-region>
            <div className="mac-toolbar-title" data-tauri-drag-region>
              {tabName}
            </div>
            <nav className="mac-tabs" role="tablist" data-tauri-drag-region>
              {TABS.map((tb) => (
                <button key={tb} type="button" role="tab" aria-selected={tab === tb} onClick={() => setTab(tb)}>
                  <TabIcon tab={tb} />
                  <span>{t(TAB_LABEL[tb])}</span>
                </button>
              ))}
            </nav>
          </header>
          <header className="settings-head">
            <p className="muted">{t("set.tagline")}</p>
          </header>
        </>
      ) : (
        <>
          <header className="settings-head">
            <h1>Yigly</h1>
            <p className="muted">{t("set.tagline")}</p>
          </header>
          <nav className="tabs" role="tablist">
            {TABS.map((tb) => (
              <button key={tb} type="button" role="tab" aria-selected={tab === tb} onClick={() => setTab(tb)}>
                {t(TAB_LABEL[tb])}
              </button>
            ))}
          </nav>
        </>
      )}

      {error && <p className="error">{t.core(error)}</p>}

      {tab === "account" &&
        (signedIn ? (
          <section>
            <p>
              {t("set.signedInAs")} <b>{user?.name || user?.email || t("set.you")}</b>
              {user?.email && user?.name ? <span className="muted"> · {user.email}</span> : null}
            </p>
            {planKey && <p className="muted">{t("set.plan", { plan: t(planKey) })}</p>}
            {allowance ? (
              <div className="allowance">
                <span className="allowance-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round(allowanceShare(allowance) * 100)}%` }} />
                </span>
                <p className="muted">{allowanceLeftText(allowance, t.locale)}</p>
              </div>
            ) : words && typeof words.used === "number" && (
              <p className="muted">
                {wordsUsedLabel(words.period, t.locale)}:{" "}
                {words.limit ? t("set.usedOf", { used: t.num(words.used), limit: t.num(words.limit) }) : t.num(words.used)}
              </p>
            )}
            {research && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={research.research && !research.locked}
                  disabled={research.locked || busy}
                  onChange={(e) => toggleResearch(e.target.checked)}
                />
                <span>
                  <b>{t("set.research")}</b>
                  <small className="muted">{t(research.locked ? "set.researchUnder18" : "set.researchHint")}</small>
                </span>
              </label>
            )}
            <div className="links">
              <button type="button" className="btn" onClick={() => act(() => ipc.openLink("account"))}>
                {t("set.accountLink")}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => act(ipc.signOut)}>
                {t("set.signOut")}
              </button>
            </div>
            <p className="muted">{t("set.signOutNote")}</p>
          </section>
        ) : (
          <section>
            <p>{t("set.signInText")}</p>
            <button type="button" className="btn pri" disabled={busy} onClick={() => act(ipc.signIn)}>
              {busy ? t("set.waiting") : t("set.signIn")}
            </button>
            {info?.devSignin && (
              <button type="button" className="btn" disabled={busy} onClick={() => act(ipc.devSignIn)}>
                {t("set.devSignIn")}
              </button>
            )}
          </section>
        ))}

      {tab === "apps" && (
        <section>
          <p className="muted">{t("set.appsIntro")}</p>
          {settings.seenApps.length === 0 && <p className="muted">{t("set.noApps")}</p>}
          <ul className="apps">
            {settings.seenApps.map((a) => {
              const on = !settings.disabledApps.includes(a.id.toLowerCase());
              return (
                <li key={a.id}>
                  <label className="switch">
                    <input type="checkbox" checked={on} onChange={(e) => ipc.setAppEnabled(a.id, e.target.checked)} />
                    {mac ? (
                      // Bundle ids (com.tinyspeck.slackmacgap) are unreadable: the app's name first.
                      <>
                        <span className="app-letter" aria-hidden="true">
                          {(a.title || a.id).trim().charAt(0).toUpperCase()}
                        </span>
                        <span>
                          <b>{a.title || a.id}</b>
                          <small className="muted">{a.id}</small>
                        </span>
                      </>
                    ) : (
                      <span>
                        <b>{a.id}</b>
                        <small className="muted">{a.title}</small>
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === "dictionary" && <DictionarySection signedIn={signedIn} />}

      {tab === "general" && (
        <section className="stack">
          <label className="row" htmlFor="ui-language">
            <span>{t("set.language")}</span>
            <select
              id="ui-language"
              className="right"
              value={settings.uiLanguage ?? "auto"}
              onChange={(e) => act(() => ipc.setUiLanguage(e.target.value as UiLanguage))}
            >
              {UI_LANGUAGES.map((l) => (
                <option key={l.value} value={l.value} lang={l.value === "bo" ? "bo" : undefined}>
                  {l.label ?? t("set.language.auto")}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">{t("set.language.hint")}</p>
          <label className="switch">
            <input type="checkbox" checked={settings.enabled} onChange={(e) => ipc.setEnabled(e.target.checked)} />
            <span>{t("set.showPill")}</span>
          </label>
          <div className="row">
            <span>
              {settings.pillDock ? t(settings.pillDock.right ? "set.dockedRight" : "set.dockedLeft") : t("set.followsText")}
            </span>
            {settings.pillDock && (
              <button type="button" className="btn" onClick={() => ipc.resetPill()}>
                {t("set.resetPill")}
              </button>
            )}
          </div>
          <label className="switch">
            <input type="checkbox" checked={settings.autoCheck} onChange={(e) => ipc.setAutoCheck(e.target.checked)} />
            <span>{t("set.autoCheck")}</span>
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.closeSelectionPopupOnOutsideClick ?? false}
              onChange={(e) => ipc.setCloseSelectionPopupOnOutsideClick(e.target.checked)}
            />
            <span>{t("set.closeOutside")}</span>
          </label>
          <p className="muted">{t("set.neverReads")}</p>
          <label className="switch">
            <input type="checkbox" checked={atLogin ?? false} disabled={atLogin === null || busy} onChange={(e) => toggleAtLogin(e.target.checked)} />
            <span>{t("set.atLogin")}</span>
          </label>
        </section>
      )}

      <footer className="settings-foot muted">
        <span className="links">
          <button type="button" className="link" onClick={() => act(() => ipc.openLink("support"))}>
            {t("set.help")}
          </button>
          <button type="button" className="link" onClick={() => act(() => ipc.openLink("privacy"))}>
            {t("set.privacy")}
          </button>
          <button type="button" className="link" onClick={() => act(() => ipc.openLink("terms"))}>
            {t("set.terms")}
          </button>
        </span>
        <span className="app-version">
          {t("set.version", { version: info?.version ?? "", date: buildDateLabel(t.locale, __BUILD_DATE__) })}
          {info && !info.apiBaseUrl.includes("herokuapp.com") ? ` · ${info.apiBaseUrl}` : ""}
        </span>
      </footer>
    </main>
  );
}

/** "Your dictionary": words Yigly never flags or changes, in every app signed in to the account. */
export function DictionarySection({ signedIn }: { signedIn: boolean }) {
  const list = useDictionary();
  const t = useT();
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await ipc.dictionaryAdd(draft);
      setDraft("");
    } catch (e) {
      setProblem(problemText(e, t.locale, list?.max));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (word: string) => {
    setProblem(null);
    try {
      await ipc.dictionaryRemove(word);
    } catch (e) {
      setProblem(problemText(e, t.locale, list?.max));
    }
  };

  const words = list?.words ?? [];
  const shown = searchWords(words, query);
  return (
    <section className="stack" aria-label={t("dict.title")}>
      <h2>{t("dict.title")}</h2>
      <p className="muted">
        {t("dict.caption")} {signedIn ? t("dict.captionSignedIn") : t("dict.captionSignedOut")}
      </p>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input aria-label={t("dict.wordLabel")} placeholder={t("dict.addPlaceholder")} value={draft} maxLength={128} onChange={(e) => setDraft(e.target.value)} />
        <button type="submit" className="btn pri" disabled={busy || !draft.trim()}>
          {t("dict.add")}
        </button>
        <span className="muted right">{countLabel(words.length, list?.max, t.locale)}</span>
      </form>
      {problem && (
        <p className="error" role="alert">
          {t.core(problem)}
        </p>
      )}
      {words.length > 0 && <input aria-label={t("dict.searchLabel")} placeholder={t("dict.search")} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />}
      {list && words.length === 0 && <p className="muted">{t("dict.empty")}</p>}
      {words.length > 0 && shown.length === 0 && <p className="muted">{t("dict.noMatch", { query })}</p>}
      <ul className="dict-list">
        {shown.map((w) => (
          <li key={w}>
            <span className={isTibetanWord(w) ? "bo" : undefined}>{w}</span>
            <button type="button" className="icon" aria-label={t("dict.remove", { word: w })} onClick={() => void remove(w)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      {list && list.pending > 0 && signedIn && <p className="muted">{t("dict.pending")}</p>}
    </section>
  );
}
