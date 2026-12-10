// Toolbar popup (plan §4 step 7, §7.5): this site's switch, pause, "Check while I type", account,
// plan, words used, settings link, sign in / sign out.

import { useEffect, useState } from "preact/hooks";
import type { AccountState } from "../bg/wire";
import type { SiteInfo } from "../content/site";
import { num, t, type MessageKey } from "../i18n";
import { hostOff, withSite, type Settings, type SettingsStore } from "../settings";
import { VersionLine } from "./version";
import type { Ask } from "./ask";

export const PLANS_URL = `${__YIGLY_WEBSITE__}/#pricing`;
/** The website's account page: name, plan, dictionary, privacy, delete account (Desktop link_url("account")). */
export const ACCOUNT_URL = `${__YIGLY_WEBSITE__}/writing/profile`;

export function planName(plan: string | undefined): string {
  if (!plan) return "";
  const key = `plan.${plan}` as MessageKey;
  if (key === "plan.free" || key === "plan.starter" || key === "plan.premium") return t(key);
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

export function wordsLine(state: AccountState): string | null {
  const w = state.words;
  if (!w) return null;
  const month = w.period === "month";
  if (w.limit === null) return t(month ? "popup.wordsMonth" : "popup.wordsToday", { used: num(w.used) });
  return t(month ? "popup.wordsMonthOf" : "popup.wordsTodayOf", { used: num(w.used), limit: num(w.limit) });
}

/** "≈ 3,800 English words and 600 Tibetan syllables left" ("or" when one allowance serves both). */
export function allowanceLine(state: AccountState): string | null {
  const a = state.allowance;
  if (!a) return null;
  return t(a.shared ? "popup.allowanceLeftOr" : "popup.allowanceLeftAnd", { en: num(a.englishWords), bo: num(a.tibetanSyllables) });
}

/** 0–1 share of the allowance used, from the fullest counter. */
export function allowanceShare(state: AccountState): number {
  const p = state.allowance?.usedPercent ?? 0;
  return Math.min(1, Math.max(0, p / 100));
}

export interface PopupProps {
  ask: Ask;
  settings: SettingsStore;
  /** The active tab's site, or null where Yigly cannot run. */
  site: () => Promise<SiteInfo | null>;
  openOptions: () => void;
}

function Toggle({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (on: boolean) => void; hint?: string; disabled?: boolean }) {
  return (
    <label class="toggle">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span>
        {label}
        {hint ? <small class="muted">{hint}</small> : null}
      </span>
    </label>
  );
}

function Controls({ settings, site, onChange }: { settings: Settings; site: SiteInfo | null | undefined; onChange: (change: (s: Settings) => Settings) => void }) {
  return (
    <section class="controls">
      {site === undefined ? null : site === null ? (
        <p class="muted">{t("popup.noSite")}</p>
      ) : site.blocked ? (
        <p class="muted">{t("popup.siteBlocked", { host: site.host, reason: t(`reason.${site.blocked}` as MessageKey) })}</p>
      ) : (
        <Toggle
          label={t("popup.onThisSite", { host: site.host })}
          checked={!hostOff(settings, site.host)}
          disabled={settings.paused}
          onChange={(on) => onChange((s) => withSite(s, site.host, !on))}
        />
      )}
      {settings.paused && site && !site.blocked ? <p class="muted">{t("popup.pausedBy")}</p> : null}
      <Toggle label={t("popup.pause")} checked={settings.paused} onChange={(on) => onChange((s) => ({ ...s, paused: on }))} />
      <Toggle
        label={t("popup.autoCheck")}
        hint={t("popup.autoCheckHint")}
        checked={settings.autoCheck}
        onChange={(on) => onChange((s) => ({ ...s, autoCheck: on }))}
      />
      <Toggle
        label={t("popup.basicCheck")}
        hint={t("popup.basicCheckHint")}
        checked={settings.basicCheck}
        onChange={(on) => onChange((s) => ({ ...s, basicCheck: on }))}
      />
    </section>
  );
}

export function Popup({ ask, settings: store, site: getSite, openOptions }: PopupProps) {
  const [state, setState] = useState<AccountState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [site, setSite] = useState<SiteInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  const load = async () => {
    const res = await ask<AccountState>({ action: "getAccount" });
    setState(res.ok ? res.data : { signedIn: false });
  };

  useEffect(() => {
    void load();
    void store.get().then(setSettings);
    void getSite().then(setSite, () => setSite(null));
    return store.watch(setSettings);
  }, []);

  const change = (fn: (s: Settings) => Settings) => {
    void store.update(fn).then(setSettings);
  };

  if (!state || !settings) return <main class="popup" aria-busy="true" />;

  const footer = (
    <>
      <p class="links">
        <button type="button" class="link" onClick={openOptions}>
          {t("popup.options")}
        </button>
      </p>
      <VersionLine />
    </>
  );

  if (!state.signedIn) {
    return (
      <main class="popup">
        <h1>{t("app.name")}</h1>
        <p>{t("popup.signInBlurb")}</p>
        <button
          class="primary"
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await ask({ action: "signIn" });
            window.close();
          }}
        >
          {t("popup.signIn")}
        </button>
        <Controls settings={settings} site={site} onChange={change} />
        {footer}
      </main>
    );
  }

  // The new plans' meter replaces the words line only when the server sends it.
  const left = allowanceLine(state);
  const words = left ? null : wordsLine(state);
  const share = allowanceShare(state);
  return (
    <main class="popup">
      <h1>{t("app.name")}</h1>
      <Controls settings={settings} site={site} onChange={change} />
      <section class="account-box">
        <p class="account">
          <b>{state.user?.name || state.user?.email}</b>
          {state.user?.name && state.user.email ? <span class="muted"> {state.user.email}</span> : null}
        </p>
        {state.plan ? <p>{t("popup.plan", { plan: planName(state.plan) })}</p> : null}
        {words ? <p class="muted">{words}</p> : null}
        {left ? (
          <div class="allowance">
            <span class={`meter${share > 0.8 ? " low" : ""}`} aria-hidden="true">
              <i style={{ width: `${Math.round(share * 100)}%` }} />
            </span>
            <p class="muted">{left}</p>
          </div>
        ) : null}
        <p>
          <a href={PLANS_URL} target="_blank" rel="noopener noreferrer">
            {t("popup.seePlans")}
          </a>
          <span aria-hidden="true"> · </span>
          <a href={ACCOUNT_URL} target="_blank" rel="noopener noreferrer">
            {t("popup.account")}
          </a>
        </p>
        {confirmOut ? (
          <div class="confirm">
            <p>{t("popup.signOutWarn")}</p>
            <button
              type="button"
              class="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await ask({ action: "signOut" });
                setBusy(false);
                setConfirmOut(false);
                await load();
              }}
            >
              {t("popup.signOutEverywhere")}
            </button>
            <button type="button" onClick={() => setConfirmOut(false)}>
              {t("popup.cancel")}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmOut(true)}>
            {t("popup.signOut")}
          </button>
        )}
      </section>
      {footer}
    </main>
  );
}
