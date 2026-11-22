// First-run tab (plan §4 step 1, §7.6 "prominent disclosure"): what Yigly reads, when it sends
// text, how to turn it off, and the sign-in button. Nothing is checked before sign-in.

import { t } from "../i18n";
import type { Ask } from "./ask";

export function Welcome({ ask }: { ask: Ask }) {
  return (
    <main class="welcome">
      <h1>{t("welcome.title")}</h1>
      <p>{t("welcome.intro")}</p>

      <h2>{t("welcome.sendsTitle")}</h2>
      <ul>
        <li>{t("welcome.sends1")}</li>
        <li>{t("welcome.sends2")}</li>
        <li>{t("welcome.sends3")}</li>
        <li>{t("welcome.sends5")}</li>
        <li>{t("welcome.sends6")}</li>
        <li>{t("welcome.sends4")}</li>
      </ul>

      <h2>{t("welcome.controlsTitle")}</h2>
      <p>{t("welcome.controls")}</p>

      <h2>{t("welcome.accountTitle")}</h2>
      <p>{t("welcome.account")}</p>
      <button class="primary" type="button" onClick={() => void ask({ action: "signIn" })}>
        {t("welcome.signIn")}
      </button>
      <p class="muted" style={{ marginTop: "16px" }}>
        <a href={`${__YIGLY_WEBSITE__}/privacy`} target="_blank" rel="noopener noreferrer">
          {t("welcome.privacy")}
        </a>
      </p>
    </main>
  );
}
