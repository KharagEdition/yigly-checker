// The hidden "rules" window: runs the instant grammar rules on this device (src/lib/rules.ts).
// It shows nothing. It also holds the user's personal dictionary (from the core), so no instant fix
// ever touches one of its words.

import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { basicCheck, lazyLinter, type BasicAnswer, type Linter } from "../../../shared/basic-check/basic";
import { himalayanWords } from "../../../shared/basic-check/words";
import { createRulesRunner, createWordList } from "../lib/rules";
import type { DictionaryView, View } from "../lib/types";

/** Where scripts/copy-harper.mjs puts Harper's WebAssembly (bundled with the app, never downloaded). */
const HARPER_WASM_URL = "/harper/harper_wasm_bg.wasm";

const wordList = createWordList();

const linter = lazyLinter(async (): Promise<Linter> => {
  // Loaded only when English is checked (about 1 s; it needs about 300 MB of memory).
  const { Dialect, LocalLinter, createBinaryModuleFromUrl } = await import("harper.js");
  const harper = new LocalLinter({ binary: createBinaryModuleFromUrl(HARPER_WASM_URL, "full"), dialect: Dialect.British });
  await harper.setup();
  await harper.importWords(himalayanWords());
  await wordList.attach(harper);
  return { lint: (text: string) => harper.lint(text, { language: "plaintext" }) };
});

export function RulesWindow() {
  useEffect(() => {
    const runner = createRulesRunner({
      check: (text) => basicCheck(linter, text, wordList.words()),
      send: (text: string, answer: BasicAnswer) => invoke("rules_result", { text, response: answer }),
    });
    let alive = true;
    // The event says only that the list changed: the words come from the core, which hands them
    // to this window and Settings only.
    const readWords = () =>
      invoke<DictionaryView>("dictionary_list")
        .then((d) => {
          if (alive) void wordList.set(d.words);
        })
        .catch(() => {});
    void readWords();
    const offWords = listen("dictionary_changed", () => void readWords());
    invoke<View>("get_view").then((v) => alive && runner.onView(v)).catch(() => {});
    const off = listen<View>("assistant", (e) => runner.onView(e.payload));
    return () => {
      alive = false;
      void off.then((f) => f());
      void offWords.then((f) => f());
    };
  }, []);
  return null;
}
