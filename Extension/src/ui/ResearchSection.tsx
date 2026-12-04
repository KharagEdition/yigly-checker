// "Help improve Yigly" on the options page: the account's research choice (consent.research), read
// and saved through the worker. Shown only when signed in. Under 18 it is off and cannot be changed.

import { useEffect, useState } from "preact/hooks";
import type { ResearchConsent } from "../bg/wire";
import { t } from "../i18n";
import type { Ask } from "./ask";

export function ResearchSection({ ask }: { ask: Ask }) {
  const [state, setState] = useState<ResearchConsent | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Signed out (or offline): the switch is not shown.
    void ask<ResearchConsent>({ action: "getResearchConsent" }).then((res) => {
      if (res.ok) setState(res.data);
    });
  }, []);

  if (!state) return null;

  const change = async (on: boolean) => {
    setBusy(true);
    setFailed(false);
    const res = await ask<ResearchConsent>({ action: "setResearchConsent", on });
    setBusy(false);
    if (res.ok) setState(res.data);
    else setFailed(true);
  };

  return (
    <div class="research">
      <label class="toggle">
        <input
          type="checkbox"
          role="switch"
          checked={state.research && !state.locked}
          disabled={state.locked || busy}
          onChange={(e) => {
            // Read now: currentTarget is gone once the event has finished.
            const on = (e.currentTarget as HTMLInputElement).checked;
            void change(on);
          }}
        />
        <span>
          {t("options.research")}
          <small class="muted">{t("options.researchHint")}</small>
          {state.locked ? <small class="muted">{t("options.researchUnder18")}</small> : null}
        </span>
      </label>
      {failed ? (
        <p class="error" role="alert">
          {t("error.other")}
        </p>
      ) : null}
    </div>
  );
}
