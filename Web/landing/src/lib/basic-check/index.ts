// The instant ("basic") check of the web editor: English grammar rules (Harper, WebAssembly) and the
// Tibetan rules, run in the browser. No text leaves the device, no words from the plan are used. The
// full AI check replaces these results for a paragraph when it runs.
//
// The logic is shared with the extension and the desktop app (shared/basic-check/); this file only loads
// Harper for the browser. One engine per language: Tibetan runs go to the Tibetan rules, English runs
// to Harper, other scripts are left to the AI check.

import { basicCheck, lazyLinter, type Linter } from "../../../../../shared/basic-check/basic";
import { himalayanWords } from "../../../../../shared/basic-check/words";

export type { BasicAnswer } from "../../../../../shared/basic-check/basic";
export { MAX_BASIC_CHARS } from "../../../../../shared/basic-check/basic";

/** Where scripts/copy-harper.mjs puts Harper's WebAssembly (served by this site, so CSP stays 'self'). */
export const HARPER_WASM_URL = "/harper/harper_wasm_bg.wasm";

async function loadHarper(): Promise<Linter> {
  // Loaded on first use only: the 20 MB WebAssembly (8 MB over the wire) and its glue are not part of the page.
  const { Dialect, LocalLinter, createBinaryModuleFromUrl } = await import("harper.js");
  // British English: closer to how our users write than American (research run, 2026-11-18).
  const harper = new LocalLinter({ binary: createBinaryModuleFromUrl(HARPER_WASM_URL, "full"), dialect: Dialect.British });
  await harper.setup();
  // Tibetan and Himalayan names, places and foods are real words, not spelling mistakes.
  await harper.importWords(himalayanWords());
  return { lint: (text: string) => harper.lint(text, { language: "plaintext" }) };
}

const linter = lazyLinter(loadHarper);

/** The basic check of one paragraph's text. Rejects if Harper cannot load (offline first visit): callers ignore it. */
export function basicCheckText(text: string) {
  return basicCheck(linter, text);
}

/** Starts loading Harper in the background (call when the user focuses the editor). Never throws. */
export function warmUpBasicCheck(): void {
  void linter().catch(() => undefined);
}
