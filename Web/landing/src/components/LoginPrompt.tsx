// ============================================
// LoginPrompt — sign in with Google or email (docs/design/SIGN_IN.md). Black and white.
// ============================================

"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { PRIVACY_URL, TERMS_URL } from "@/lib/site";
import {
  authErrorKey,
  createEmailAccount,
  MIN_PASSWORD,
  sendResetEmail,
  signInWithEmail,
  validEmail,
} from "@/lib/email-auth";

type Mode = "signIn" | "create" | "reset" | "resetSent";

interface LoginPromptProps {
  onSignIn: () => Promise<void>;
  isLoading?: boolean;
  className?: string;
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

const input =
  "w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:border-foreground";
const primary =
  "w-full px-4 py-2.5 rounded-lg bg-foreground text-background font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed";
const link = "text-foreground underline underline-offset-2 hover:opacity-80";

export function LoginPrompt({ onSignIn, isLoading = false, className = "" }: LoginPromptProps) {
  const t = useT();
  const [mode, setMode] = useState<Mode>("signIn");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signupStarted = useRef(false);

  const go = (m: Mode) => {
    if (m === "create" && !signupStarted.current) {
      signupStarted.current = true;
      track("signup_started");
    }
    setMode(m);
    setError(null);
  };

  /** Shows a sign-in error and reports its kind (never the email). */
  const fail = (e: unknown) => {
    const key = authErrorKey(e);
    setError(t(key));
    track("error_shown", { code: key.replace(/^auth\.err\./, "auth_") });
  };

  const google = async () => {
    setError(null);
    track("sign_in_method_selected", { method: "google" });
    try {
      await onSignIn();
    } catch (e) {
      fail(e);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === "create" && !name.trim()) return setError(t("auth.err.nameRequired"));
    if (!validEmail(email)) return setError(t("auth.err.email"));
    if (mode !== "reset" && password.length < (mode === "create" ? MIN_PASSWORD : 1)) return setError(t("auth.err.weak"));
    setBusy(true);
    if (mode !== "reset") track("sign_in_method_selected", { method: "email" });
    try {
      if (mode === "signIn") await signInWithEmail(email, password);
      else if (mode === "create") await createEmailAccount(name, email, password);
      else {
        await sendResetEmail(email);
        setMode("resetSent");
      }
      // Signed in: the auth listener exchanges the token and the page switches to the app.
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const working = busy || isLoading;

  return (
    <div className={`flex items-center justify-center min-h-[60vh] ${className}`}>
      <div className="max-w-sm w-full mx-auto px-4">
        <div className="bg-surface-elevated border border-border rounded-2xl p-7">
          <div className="flex items-center gap-2 mb-5">
            <span className="w-7 h-7 rounded-md border-[1.5px] border-foreground grid place-items-center text-[11px] font-semibold">YC</span>
            <span className="font-semibold text-foreground">Yigly Checker</span>
          </div>

          {mode === "reset" || mode === "resetSent" ? (
            <>
              <h2 className="text-xl font-semibold text-foreground mb-1">{t("auth.resetTitle")}</h2>
              {mode === "resetSent" ? (
                <p className="text-sm text-foreground-secondary mt-3 mb-5" role="status">
                  {t("auth.resetSent", { email: email.trim() })}
                </p>
              ) : (
                <form onSubmit={submit} className="space-y-3 mt-3" noValidate>
                  <p className="text-sm text-foreground-secondary">{t("auth.resetBody")}</p>
                  <label className="block">
                    <span className="block text-sm font-medium text-foreground mb-1">{t("auth.email")}</span>
                    <input className={input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </label>
                  {error && <p className="text-sm text-foreground border-l-2 border-foreground pl-2" role="alert">{error}</p>}
                  <button type="submit" className={primary} disabled={working}>
                    {working ? t("auth.working") : t("auth.sendReset")}
                  </button>
                </form>
              )}
              <button type="button" className={`${link} text-sm mt-4`} onClick={() => go("signIn")}>
                {t("auth.back")}
              </button>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold text-foreground mb-1">{mode === "create" ? t("auth.create") : t("auth.title")}</h2>
              <p className="text-sm text-foreground-secondary mb-5">{t("auth.subtitle")}</p>

              <button
                type="button"
                onClick={google}
                disabled={working}
                className="w-full px-4 py-2.5 rounded-lg border border-border bg-surface-elevated text-foreground font-medium hover:bg-surface-hover disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <GoogleMark />
                {t("auth.google")}
              </button>

              <div className="flex items-center gap-3 my-5 text-xs text-foreground-tertiary">
                <span className="h-px flex-1 bg-border" />
                {t("auth.or")}
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={submit} className="space-y-3" noValidate>
                {mode === "create" && (
                  <label className="block">
                    <span className="block text-sm font-medium text-foreground mb-1">{t("auth.name")}</span>
                    <input className={input} autoComplete="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  </label>
                )}
                <label className="block">
                  <span className="block text-sm font-medium text-foreground mb-1">{t("auth.email")}</span>
                  <input className={input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <label className="block">
                  <span className="block text-sm font-medium text-foreground mb-1">{t("auth.password")}</span>
                  <span className="relative block">
                    <input
                      className={`${input} pr-16`}
                      type={show ? "text" : "password"}
                      autoComplete={mode === "create" ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-foreground-secondary px-2 py-1" onClick={() => setShow((s) => !s)}>
                      {show ? t("auth.hide") : t("auth.show")}
                    </button>
                  </span>
                  {mode === "create" && <span className="block text-xs text-foreground-tertiary mt-1">{t("auth.passwordHint")}</span>}
                </label>
                {error && <p className="text-sm text-foreground border-l-2 border-foreground pl-2" role="alert">{error}</p>}
                <button type="submit" className={primary} disabled={working}>
                  {working ? t("auth.working") : mode === "create" ? t("auth.create") : t("auth.continue")}
                </button>
              </form>

              {mode === "signIn" ? (
                <>
                  <button type="button" className={`${link} text-sm mt-3`} onClick={() => go("reset")}>
                    {t("auth.forgot")}
                  </button>
                  <p className="text-sm text-foreground-secondary text-center mt-4">
                    {t("auth.new")}{" "}
                    <button type="button" className={link} onClick={() => go("create")}>
                      {t("auth.createLink")}
                    </button>
                  </p>
                </>
              ) : (
                <p className="text-sm text-foreground-secondary text-center mt-4">
                  {t("auth.have")}{" "}
                  <button type="button" className={link} onClick={() => go("signIn")}>
                    {t("auth.signInLink")}
                  </button>
                </p>
              )}
            </>
          )}

          <p className="text-xs text-foreground-tertiary text-center mt-5">
            {t("auth.terms")}{" "}
            <Link href={TERMS_URL} className="underline">{t("footer.terms")}</Link> ·{" "}
            <Link href={PRIVACY_URL} className="underline">{t("footer.privacy")}</Link>
          </p>
          <p className="text-xs text-foreground-tertiary text-center mt-2">{t("login.freeNote")}</p>
        </div>
      </div>
    </div>
  );
}
