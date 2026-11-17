// ============================================
// ExtensionHandoff — the confirm step of /extension-signin. Shows which account the Yigly browser
// extension will get and sends nothing until the user clicks "Sign in to the Yigly extension".
// ============================================

"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  findWaitingExtension,
  pageRuntime,
  sendToExtension,
  type HandoffResult,
  type RuntimeLike,
} from "@/lib/extension-signin";

interface ExtensionHandoffProps {
  state: string;
  /** The signed-in account, as shown to the user. */
  account: string;
  /** A fresh Firebase ID token for that account. */
  getToken: () => Promise<string>;
  onUseAnotherAccount: () => void;
  /** Injected in tests. */
  runtime?: RuntimeLike | null;
  /** Tests only: jsdom cannot create trusted clicks. */
  requireTrustedClick?: boolean;
}

type Status = "looking" | "confirm" | "sending" | "done" | "missing" | "refused" | "failed";

export function ExtensionHandoff({ state, account, getToken, onUseAnotherAccount, runtime, requireTrustedClick = true }: ExtensionHandoffProps) {
  const [status, setStatus] = useState<Status>("looking");
  const [extensionId, setExtensionId] = useState<string | null>(null);
  const sending = useRef(false);
  const rt = runtime === undefined ? pageRuntime() : runtime;

  useEffect(() => {
    let live = true;
    void findWaitingExtension(rt, state).then((id) => {
      if (!live) return;
      setExtensionId(id);
      setStatus(id ? "confirm" : "missing");
    });
    return () => {
      live = false;
    };
  }, [rt, state]);

  const send = async (event: React.MouseEvent) => {
    // A real click only: a script on this page cannot hand the account over by itself.
    if ((requireTrustedClick && !event.nativeEvent.isTrusted) || sending.current || !extensionId) return;
    sending.current = true;
    setStatus("sending");
    let result: HandoffResult;
    try {
      result = await sendToExtension(rt, extensionId, state, await getToken());
    } catch {
      result = "refused";
    }
    sending.current = false;
    setStatus(result === "signed-in" ? "done" : result === "no-extension" ? "failed" : "refused");
  };

  if (status === "looking") return <p className="text-center">Looking for the Yigly extension…</p>;
  if (status === "missing") {
    return (
      <p className="text-center">
        The Yigly extension is not waiting for a sign-in. Click “Sign in” in the extension again, and use the tab it opens.
      </p>
    );
  }
  if (status === "sending") return <p className="text-center">Signing you in to the Yigly extension…</p>;
  if (status === "done") {
    return (
      <p className="text-center" role="status">
        Signed in. You can close this tab.
      </p>
    );
  }
  return (
    <div className="max-w-md mx-auto text-center space-y-4">
      <p>
        Sign in to the Yigly browser extension as <b>{account}</b>?
      </p>
      <p className="text-sm opacity-70">Only continue if you just clicked “Sign in” in the Yigly extension.</p>
      {status === "refused" && <p role="alert">The extension refused this sign-in. Start again from the extension.</p>}
      {status === "failed" && <p role="alert">That didn&apos;t work. Try again, or start again from the extension.</p>}
      <div className="flex flex-col gap-2 items-center">
        <button type="button" onClick={send} className="px-5 py-2 rounded-full bg-foreground text-background font-medium">
          Sign in to the Yigly extension
        </button>
        <button type="button" onClick={onUseAnotherAccount} className="text-sm underline">
          Use a different account
        </button>
      </div>
    </div>
  );
}
