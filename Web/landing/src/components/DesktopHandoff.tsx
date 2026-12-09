// ============================================
// DesktopHandoff — the confirm step of /desktop-signin. Shows which account Yigly Desktop will
// get and sends nothing until the user clicks "Sign in to Yigly Desktop".
// ============================================

"use client";

import React, { useRef, useState } from "react";
import { submitToLoopback, type LoopbackTarget } from "@/lib/desktop-signin";
import { useT } from "@/lib/i18n";

interface DesktopHandoffProps {
  target: LoopbackTarget;
  /** The signed-in account, as shown to the user. */
  account: string;
  /** A fresh Firebase ID token for that account. */
  getToken: () => Promise<string>;
  onUseAnotherAccount: () => void;
  /** Injected in tests. */
  submit?: (target: LoopbackTarget, token: string) => void;
}

/** A message with the account in bold where it says {account}. */
export function WithAccount({ text, account }: { text: string; account: string }) {
  const [before, after = ""] = text.split("{account}");
  return (
    <p>
      {before}
      <b>{account}</b>
      {after}
    </p>
  );
}

export function DesktopHandoff({ target, account, getToken, onUseAnotherAccount, submit = submitToLoopback }: DesktopHandoffProps) {
  const t = useT();
  const [status, setStatus] = useState<"confirm" | "sending" | "failed">("confirm");
  const sending = useRef(false);

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setStatus("sending");
    try {
      submit(target, await getToken());
    } catch {
      sending.current = false;
      setStatus("failed");
    }
  };

  if (status === "sending") {
    return <p className="text-center">{t("handoff.desktop.sending")}</p>;
  }
  return (
    <div className="max-w-md mx-auto text-center space-y-4">
      <WithAccount text={t("handoff.desktop.confirm")} account={account} />
      <p className="text-sm text-foreground-secondary">{t("handoff.desktop.onlyIf")}</p>
      {status === "failed" && <p role="alert">{t("handoff.desktop.failed")}</p>}
      <div className="flex flex-col gap-2 items-center">
        <button type="button" onClick={send} className="px-5 py-2 rounded-full bg-foreground text-background font-medium">
          {t("handoff.desktop.button")}
        </button>
        <button type="button" onClick={onUseAnotherAccount} className="text-sm underline">
          {t("handoff.otherAccount")}
        </button>
      </div>
    </div>
  );
}
