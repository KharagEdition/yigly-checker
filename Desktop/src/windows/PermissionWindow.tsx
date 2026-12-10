// macOS only: asks for the Accessibility permission (design: Desktop/design/mac/index.html §2).
// Shown at start while Yigly is not allowed, and from the menu bar's "Allow Accessibility access…".
// It checks every second and moves on by itself once the user turned Yigly on in System Settings.

import { useEffect, useState } from "react";
import { ipc } from "../lib/ipc";
import { useT } from "../lib/i18n";

/** How often the window asks whether access was given (ms). */
export const POLL_MS = 1000;

export function PermissionWindow() {
  const t = useT();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let done = false;
    const check = () =>
      ipc
        .accessibilityStatus()
        .then((ok) => {
          if (ok && !done) {
            done = true;
            setAllowed(true);
            // A moment to read "Allowed", then on to Settings.
            setTimeout(() => ipc.permissionDone().catch(() => {}), 800);
          }
        })
        .catch(() => {});
    check();
    const timer = setInterval(check, POLL_MS);
    return () => {
      done = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="perm">
      <div className="perm-logo" aria-hidden>
        Y
      </div>
      <h1>{t("perm.title")}</h1>
      <p>{t("perm.body")}</p>
      <div className="perm-row">
        <span>
          <b>Accessibility</b>
          <br />
          <small className="muted">{t("perm.axWhy")}</small>
        </span>
        <span className={allowed ? "perm-tag ok" : "perm-tag"}>{t(allowed ? "perm.allowed" : "perm.needed")}</span>
      </div>
      <ol>
        <li>{t("perm.step1")}</li>
        <li>{t("perm.step2")}</li>
        <li>{t("perm.step3")}</li>
      </ol>
      <div className={allowed ? "perm-status ok" : "perm-status"} role="status">
        <span className="dot" aria-hidden />
        <span>{t(allowed ? "perm.granted" : "perm.waiting")}</span>
      </div>
      <p className="muted perm-note">{t("set.neverReads")}</p>
      <div className="perm-actions">
        <button type="button" className="btn" onClick={() => ipc.permissionLater().catch(() => {})}>
          {t("perm.later")}
        </button>
        <button type="button" className="btn pri" disabled={allowed} onClick={() => ipc.openAccessibilitySettings().catch(() => {})}>
          {t("perm.open")}
        </button>
      </div>
    </div>
  );
}
