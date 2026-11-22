// Settings, opened from the tray: account, apps (per-app off switch), general.

import { useEffect, useState } from "react";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { errorText, ipc, useSettings, useView } from "../lib/ipc";

type Tab = "account" | "apps" | "general";

/** The backend's plan ids, as the website names them. */
const PLAN_NAMES: Record<string, string> = { free: "Free", starter: "Starter", premium: "Premium" };

interface Words {
  used?: number;
  limit?: number | null;
  period?: string;
}

/** "Words used today", "Words used this month"… (the plan's period). */
export function wordsUsedLabel(period?: string): string {
  return period === "day" ? "Words used today" : `Words used this ${period ?? "period"}`;
}

export function SettingsWindow() {
  const [settings] = useSettings();
  const view = useView();
  const [tab, setTab] = useState<Tab>("account");
  const [info, setInfo] = useState<{ version: string; apiBaseUrl: string; devSignin: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [words, setWords] = useState<Words | null>(null);
  const [atLogin, setAtLogin] = useState<boolean | null>(null);
  const [plan, setPlan] = useState<string | null>(null);

  const signedIn = view?.signedIn ?? false;

  useEffect(() => {
    ipc.appInfo().then(setInfo).catch(() => {});
    isEnabled().then(setAtLogin).catch(() => setAtLogin(null));
  }, []);

  useEffect(() => {
    if (!signedIn) {
      setWords(null);
      setPlan(null);
      return;
    }
    ipc
      .quota()
      .then((q) => setWords((q.words as Words) ?? null))
      .catch(() => setWords(null));
    // Also brings back the name and email if the app only knew "you".
    ipc
      .account()
      .then((a) => setPlan(a.unlimited ? "Unlimited" : (PLAN_NAMES[a.plan ?? ""] ?? null)))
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

  if (!settings) return <main className="settings" />;
  const user = settings.user;

  return (
    <main className="settings">
      <header className="settings-head">
        <h1>Yigly</h1>
        <p className="muted">Grammar help in every app. Click the pill beside the field you type in.</p>
      </header>
      <nav className="tabs" role="tablist">
        {(["account", "apps", "general"] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === "account" ? "Account" : t === "apps" ? "Apps" : "General"}
          </button>
        ))}
      </nav>

      {error && <p className="error">{error}</p>}

      {tab === "account" &&
        (signedIn ? (
          <section>
            <p>
              Signed in as <b>{user?.name || user?.email || "you"}</b>
              {user?.email && user?.name ? <span className="muted"> · {user.email}</span> : null}
            </p>
            {plan && <p className="muted">Plan: {plan}</p>}
            {words && typeof words.used === "number" && (
              <p className="muted">
                {wordsUsedLabel(words.period)}: {words.used}
                {words.limit ? ` of ${words.limit}` : ""}
              </p>
            )}
            <div className="links">
              <button type="button" className="btn" onClick={() => act(() => ipc.openLink("website"))}>
                Your account and plan on the website
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => act(ipc.signOut)}>
                Sign out on all devices
              </button>
            </div>
            <p className="muted">Signing out here also signs you out of Yigly on your phone, the website and your other computers.</p>
          </section>
        ) : (
          <section>
            <p>Sign in with your Yigly account — the same one as the phone app and the website.</p>
            <button type="button" className="btn pri" disabled={busy} onClick={() => act(ipc.signIn)}>
              {busy ? "Waiting for the browser…" : "Sign in with your browser"}
            </button>
            {info?.devSignin && (
              <button type="button" className="btn" disabled={busy} onClick={() => act(ipc.devSignIn)}>
                Dev sign-in (local backend)
              </button>
            )}
          </section>
        ))}

      {tab === "apps" && (
        <section>
          <p className="muted">Turn Yigly off in apps where you don't want the pill. Apps appear here once you type in them.</p>
          {settings.seenApps.length === 0 && <p className="muted">No apps yet.</p>}
          <ul className="apps">
            {settings.seenApps.map((a) => {
              const on = !settings.disabledApps.includes(a.id.toLowerCase());
              return (
                <li key={a.id}>
                  <label className="switch">
                    <input type="checkbox" checked={on} onChange={(e) => ipc.setAppEnabled(a.id, e.target.checked)} />
                    <span>
                      <b>{a.id}</b>
                      <small className="muted">{a.title}</small>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === "general" && (
        <section className="stack">
          <label className="switch">
            <input type="checkbox" checked={settings.enabled} onChange={(e) => ipc.setEnabled(e.target.checked)} />
            <span>Show the Yigly pill</span>
          </label>
          <div className="row">
            <span>
              {settings.pillDock
                ? `The pill is docked at the ${settings.pillDock.right ? "right" : "left"} edge of the screen.`
                : "The pill sits next to the text you type. Drag it to the side of the screen to keep it there."}
            </span>
            {settings.pillDock && (
              <button type="button" className="btn" onClick={() => ipc.resetPill()}>
                Put the pill back next to the text
              </button>
            )}
          </div>
          <label className="switch">
            <input type="checkbox" checked={settings.autoCheck} onChange={(e) => ipc.setAutoCheck(e.target.checked)} />
            <span>Check while I type: send the field's text to Yigly 3 s after I stop (off: only when I click the pill)</span>
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.closeSelectionPopupOnOutsideClick ?? false}
              onChange={(e) => ipc.setCloseSelectionPopupOnOutsideClick(e.target.checked)}
            />
            <span>Close the selection popup when I click outside it (off: close it with × or Escape)</span>
          </label>
          <p className="muted">
            Yigly never reads password fields, card, PIN or one-time-code fields, terminals, password managers, remote
            desktops, or bank and payment pages.
          </p>
          <label className="switch">
            <input type="checkbox" checked={atLogin ?? false} disabled={atLogin === null || busy} onChange={(e) => toggleAtLogin(e.target.checked)} />
            <span>Start Yigly when I sign in to the computer</span>
          </label>
        </section>
      )}

      <footer className="settings-foot muted">
        <span className="links">
          <button type="button" className="link" onClick={() => act(() => ipc.openLink("support"))}>
            Help &amp; feedback
          </button>
          <button type="button" className="link" onClick={() => act(() => ipc.openLink("privacy"))}>
            Privacy Policy
          </button>
          <button type="button" className="link" onClick={() => act(() => ipc.openLink("terms"))}>
            Terms of Service
          </button>
        </span>
        Yigly Desktop {info?.version}
        {info && !info.apiBaseUrl.includes("herokuapp.com") ? ` · ${info.apiBaseUrl}` : ""}
      </footer>
    </main>
  );
}
