// The instant ("basic") check of the web editor: English grammar rules (Harper, WebAssembly) and the
// Tibetan rules, run in the browser; no words from the plan are used. Signed in and online, the final
// text and the rule results are sent to the server's safety layer once the text settles
// (lib/rulesUpload.ts, shared/basic-check/rules-upload.ts). The full AI check replaces these results
// for a paragraph when it runs.
//
// The logic is shared with the extension and the desktop app (shared/basic-check/); this file only loads
// Harper for the browser. One engine per language: Tibetan runs go to the Tibetan rules, English runs
// to Harper, other scripts are left to the AI check.

import { basicCheck, lazyLinter, type Linter } from "../../../../../shared/basic-check/basic";
import { himalayanWords } from "../../../../../shared/basic-check/words";
import { importDictionaryWords, type HarperWordList } from "../../../../../shared/basic-check/harper-words";

export type { BasicAnswer } from "../../../../../shared/basic-check/basic";
export { MAX_BASIC_CHARS } from "../../../../../shared/basic-check/basic";

/**
 * Where scripts/copy-harper.mjs puts Harper's WebAssembly (served by this site, so CSP stays 'self'):
 * one folder per harper.js version, so after an upgrade no browser cache can pair the old WebAssembly
 * with the new JavaScript. The version is read from node_modules/harper.js by next.config.ts.
 */
export function harperWasmUrl(version: string | undefined): string {
  if (!version || !/^[0-9A-Za-z.+-]+$/.test(version)) throw new Error(`harper.js version not set: ${version}`);
  return `/harper/${version}/harper_wasm_bg.wasm`;
}

/** After a failed Harper load, the next try waits this long (no fetch of the 20 MB file per paragraph). */
export const HARPER_RETRY_MS = 60_000;

/** The user's personal dictionary as last given to basicCheckText: Harper learns these words too. */
let wantedWords: readonly string[] = [];

/**
 * Keeps Harper's added words in step with `wantedWords` (plan §3.3). One change at a time: a removal
 * clears Harper's added words and imports them again, which must not interleave with another change.
 */
export function harperWordSync(harper: HarperWordList, wanted: () => readonly string[]): () => Promise<void> {
  let applied: readonly string[] = [];
  let chain: Promise<void> = Promise.resolve();
  return () => {
    chain = chain
      .then(async () => {
        const target = wanted();
        if (target.length === applied.length && target.every((w, i) => w === applied[i])) return;
        await importDictionaryWords(harper, target, applied);
        applied = [...target];
      })
      // Harper refused the words: tried again before the next lint. The answer filter still keeps them.
      .catch(() => undefined);
    return chain;
  };
}

async function loadHarper(): Promise<Linter> {
  // Loaded on first use only: the 20 MB WebAssembly (8 MB over the wire) and its glue are not part of the page.
  const { Dialect, LocalLinter, createBinaryModuleFromUrl } = await import("harper.js");
  // British English: closer to how our users write than American (research run, 2026-11-18).
  const harper = new LocalLinter({ binary: createBinaryModuleFromUrl(harperWasmUrl(process.env.NEXT_PUBLIC_HARPER_VERSION), "full"), dialect: Dialect.British });
  await harper.setup();
  // Tibetan and Himalayan names, places and foods are real words, not spelling mistakes.
  await harper.importWords(himalayanWords());
  // And the user's own words (their personal dictionary), brought up to date before each lint.
  const syncWords = harperWordSync(harper, () => wantedWords);
  await syncWords();
  return {
    lint: async (text: string) => {
      await syncWords();
      return harper.lint(text, { language: "plaintext" });
    },
  };
}

const linter = lazyLinter(loadHarper, HARPER_RETRY_MS);

/**
 * The basic check of one paragraph's text. Rejects if Harper cannot load (offline first visit) and the
 * text has no Tibetan; mixed text then answers with its Tibetan results and `englishSkipped`.
 * `words` is the user's personal dictionary: no suggestion that changes one of them is returned, and
 * Harper knows them as words. They stay on this device.
 */
export function basicCheckText(text: string, words: readonly string[] = []) {
  wantedWords = words;
  return basicCheck(linter, text, words);
}

/** Starts loading Harper in the background (call when the user focuses the editor). Never throws. */
export function warmUpBasicCheck(): void {
  void linter().catch(() => undefined);
}
