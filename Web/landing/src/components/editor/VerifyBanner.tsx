"use client";

// ============================================
// VerifyBanner — shown to email+password users until they open the verification link.
// ============================================

import React, { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { useT } from "@/lib/i18n";
import { checkVerified, needsVerification, resendVerification } from "@/lib/email-auth";

const COOLDOWN_S = 60;

export function VerifyBanner() {
  const t = useT();
  const [show, setShow] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    setShow(needsVerification());
    return auth.onAuthStateChanged(() => setShow(needsVerification()));
  }, []);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  if (!show) return null;

  const resend = async () => {
    try {
      await resendVerification();
      setNote(t("auth.verify.sent"));
    } catch {
      setNote(t("auth.err.tooMany"));
    }
    setWait(COOLDOWN_S);
  };

  const done = async () => {
    if (await checkVerified()) {
      setNote(t("auth.verify.thanks"));
      setTimeout(() => setShow(false), 1500);
    } else {
      setNote(t("auth.verify.notYet"));
    }
  };

  return (
    <div className="yg-notice" role="status">
      {t("auth.verify.banner", { email: auth.currentUser?.email ?? "" })}
      <div className="yg-row" style={{ marginTop: 8 }}>
        <button type="button" className="yg-btn sm" onClick={resend} disabled={wait > 0}>
          {wait > 0 ? t("auth.verify.wait", { n: wait }) : t("auth.verify.resend")}
        </button>
        <button type="button" className="yg-btn sm pri" onClick={done}>
          {t("auth.verify.done")}
        </button>
        {note && <span className="yg-hint" style={{ margin: 0 }}>{note}</span>}
      </div>
    </div>
  );
}
