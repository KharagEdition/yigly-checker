// Toolbar popup (plan §4 step 7): account, plan, words used, sign in / sign out.
// Site switch, pause and "Check while I type" arrive with the controls PR (plan phase 6).

import { useEffect, useState } from "preact/hooks";
import type { AccountState } from "../bg/wire";
import type { Ask } from "./ask";

export const PLANS_URL = `${__YIGLY_WEBSITE__}/#pricing`;

function planName(plan: string | undefined): string {
  if (!plan) return "";
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

export function wordsLine(state: AccountState): string | null {
  const w = state.words;
  if (!w) return null;
  const period = w.period === "month" ? "this month" : "today";
  if (w.limit === null) return `Words used ${period}: ${w.used.toLocaleString("en-US")}`;
  return `Words used ${period}: ${w.used.toLocaleString("en-US")} of ${w.limit.toLocaleString("en-US")}`;
}

export function Popup({ ask }: { ask: Ask }) {
  const [state, setState] = useState<AccountState | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  const load = async () => {
    const res = await ask<AccountState>({ action: "getAccount" });
    setState(res.ok ? res.data : { signedIn: false });
  };

  useEffect(() => {
    void load();
  }, []);

  if (!state) return <main class="popup" aria-busy="true" />;

  if (!state.signedIn) {
    return (
      <main class="popup">
        <h1>Yigly Checker</h1>
        <p>Sign in with your Yigly account — the same one as the phone app and the website.</p>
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
          Sign in
        </button>
      </main>
    );
  }

  const words = wordsLine(state);
  return (
    <main class="popup">
      <h1>Yigly Checker</h1>
      <p class="account">
        <b>{state.user?.name || state.user?.email}</b>
        {state.user?.name && state.user.email ? <span class="muted"> {state.user.email}</span> : null}
      </p>
      {state.plan ? <p>Plan: {planName(state.plan)}</p> : null}
      {words ? <p class="muted">{words}</p> : null}
      <p>
        <a href={PLANS_URL} target="_blank" rel="noopener noreferrer">
          See plans
        </a>
      </p>
      {confirmOut ? (
        <div class="confirm">
          <p>Signing out here also signs you out of Yigly on your other devices.</p>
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
            Sign out everywhere
          </button>
          <button type="button" onClick={() => setConfirmOut(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmOut(true)}>
          Sign out
        </button>
      )}
    </main>
  );
}
