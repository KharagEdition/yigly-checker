"use client";

// ============================================
// Delete account, on /delete-account. Signed out: sign in, or email us. Signed in: type DELETE,
// prove it is you again (Google popup or password), and the account is erased at once.
// ============================================

import React, { useRef, useState } from "react";
import Link from "next/link";
import { LoginPrompt } from "@/components/LoginPrompt";
import { useAuth } from "@/contexts/AuthContext";
import { AccountDeletionError, deleteAccount, reauthMethod } from "@/lib/account-deletion";
import { useT, type MessageKey } from "@/lib/i18n";
import { SUPPORT_EMAIL } from "@/lib/site";

/** Typed to confirm, so an account is never deleted by a stray click. */
const DELETE_WORD = "DELETE";
const DELETION_MAIL = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Account deletion request")}`;

const card = "bg-surface-elevated border border-border rounded-2xl p-6 md:p-8";
const field =
  "w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:border-foreground";

function EmailFallback({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <p className={`text-sm text-foreground-secondary ${className}`}>
      {t("profile.del.emailInstead")}{" "}
      <a href={DELETION_MAIL} className="text-primary hover:underline">
        {SUPPORT_EMAIL}
      </a>
    </p>
  );
}

export function DeleteAccountPanel() {
  const t = useT();
  const { user, isAuthenticated, isLoading, isSigningIn, signIn } = useAuth();
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const sending = useRef(false);

  // Checked first: deleting signs the user out, and the result must stay on screen.
  if (done) {
    return (
      <div className={card} role="status">
        <h3 className="text-xl font-semibold text-foreground mb-2">{t("profile.del.done")}</h3>
        <p className="text-foreground-secondary">{t("profile.del.doneBody")}</p>
      </div>
    );
  }

  // `busy` while signed out: the device forgets the session just before the deletion call returns.
  if (isLoading || (busy && !isAuthenticated)) return <div className={`${card} min-h-40`} aria-busy="true" />;

  if (!isAuthenticated) {
    // No card of its own: the sign-in prompt is already one.
    return (
      <div className="space-y-4">
        <p className="text-foreground font-medium text-center">{t("profile.del.signIn")}</p>
        <LoginPrompt onSignIn={signIn} isLoading={isSigningIn} className="min-h-0!" />
        <EmailFallback className="text-center" />
      </div>
    );
  }

  const method = reauthMethod();
  const ready = typed.trim().toUpperCase() === DELETE_WORD && (method !== "password" || password.length > 0);

  const remove = async () => {
    if (sending.current || !ready) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(method === "password" ? { password } : {});
      setDone(true);
    } catch (e) {
      setError(e instanceof AccountDeletionError ? e.key : "profile.del.err.failed");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className={`${card} space-y-4`}>
      <p className="text-sm text-foreground-secondary">
        {t("profile.del.signedInAs")} <b className="text-foreground">{user?.email}</b>
      </p>

      {method ? (
        <div className="space-y-3 border border-error rounded-xl p-4 md:p-5">
          <h3 className="font-semibold text-foreground">{t("profile.deleteTitle")}</h3>
          <p className="text-sm text-foreground-secondary">{t("profile.deleteBody", { word: DELETE_WORD })}</p>
          <input
            className={field}
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={DELETE_WORD}
            autoComplete="off"
            aria-label={t("profile.del.confirmLabel", { word: DELETE_WORD })}
          />
          {method === "password" ? (
            <div>
              <label className="block">
                <span className="block text-sm font-medium text-foreground mb-1">{t("auth.password")}</span>
                <input
                  className={field}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="del-password-hint"
                />
              </label>
              <p id="del-password-hint" className="text-xs text-foreground-tertiary mt-1">
                {t("profile.del.passwordHint")}
              </p>
            </div>
          ) : (
            <p className="text-xs text-foreground-tertiary">{t("profile.del.googleHint")}</p>
          )}
          {error && (
            <p className="text-sm text-foreground border-l-2 border-error pl-2" role="alert">
              {t(error, { email: SUPPORT_EMAIL })}
            </p>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/writing/profile" className="px-4 py-2 rounded-lg border border-border text-foreground font-medium hover:bg-surface-hover">
              {t("profile.cancel")}
            </Link>
            <button
              type="button"
              onClick={remove}
              disabled={!ready || busy}
              aria-busy={busy}
              className="px-4 py-2 rounded-lg border border-error text-error font-medium hover:bg-error-subtle disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {busy ? t("profile.del.working") : t("profile.delete")}
            </button>
          </div>
        </div>
      ) : null}

      <EmailFallback />
    </div>
  );
}
