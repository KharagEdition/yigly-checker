// First-run tab (plan §4 step 1, §7.6 "prominent disclosure"): what Yigly reads, when it sends
// text, and the sign-in button. Nothing is checked before sign-in.

import type { Ask } from "./ask";

export function Welcome({ ask }: { ask: Ask }) {
  return (
    <main class="welcome">
      <h1>Welcome to Yigly Checker</h1>
      <p>Yigly checks the writing in text boxes on web pages, in English and Tibetan.</p>

      <h2>What Yigly sends, and when</h2>
      <ul>
        <li>
          When you click the Yigly pill in a text box, the text around your cursor (up to your plan's limit) is sent
          to the Yigly server to be checked. The server uses AI model providers to check it.
        </li>
        <li>Nothing is sent before you sign in and click the pill. “Check while I type” is off unless you turn it on.</li>
        <li>Yigly never reads the page address, other tabs, your history, or password and payment fields.</li>
        <li>Single-line boxes, code editors, and banking, payment, password-manager and health sites are never checked.</li>
      </ul>

      <h2>Your account</h2>
      <p>Use the same Yigly account as the phone app and the website.</p>
      <button class="primary" type="button" onClick={() => void ask({ action: "signIn" })}>
        Sign in
      </button>
      <p class="muted" style={{ marginTop: "16px" }}>
        <a href={`${__YIGLY_WEBSITE__}/privacy`} target="_blank" rel="noopener noreferrer">
          Privacy policy
        </a>
      </p>
    </main>
  );
}
