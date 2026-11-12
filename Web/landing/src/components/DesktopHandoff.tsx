// ============================================
// DesktopHandoff — the confirm step of /desktop-signin. Shows which account Yigly Desktop will
// get and sends nothing until the user clicks "Sign in to Yigly Desktop".
// ============================================

"use client";

import React, { useRef, useState } from "react";
import { submitToLoopback, type LoopbackTarget } from "@/lib/desktop-signin";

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

export function DesktopHandoff({ target, account, getToken, onUseAnotherAccount, submit = submitToLoopback }: DesktopHandoffProps) {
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
    return <p className="text-center">Signing you in to Yigly Desktop… You can close this tab when it says you&apos;re signed in.</p>;
  }
  return (
    <div className="max-w-md mx-auto text-center space-y-4">
      <p>
        Sign in to Yigly Desktop on this computer as <b>{account}</b>?
      </p>
      <p className="text-sm opacity-70">Only continue if you just clicked “Sign in with your browser” in the Yigly Desktop app.</p>
      {status === "failed" && <p role="alert">That didn&apos;t work. Try again, or start again from Yigly Desktop.</p>}
      <div className="flex flex-col gap-2 items-center">
        <button type="button" onClick={send} className="px-5 py-2 rounded-full bg-foreground text-background font-medium">
          Sign in to Yigly Desktop
        </button>
        <button type="button" onClick={onUseAnotherAccount} className="text-sm underline">
          Use a different account
        </button>
      </div>
    </div>
  );
}
