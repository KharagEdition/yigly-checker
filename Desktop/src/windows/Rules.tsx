// The hidden "rules" window: runs the instant grammar rules on this device (src/lib/rules.ts).
// It shows nothing.

import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { basicCheck, lazyLinter, type BasicAnswer, type Linter } from "../../../shared/basic-check/basic";
import { himalayanWords } from "../../../shared/basic-check/words";
import { createRulesRunner } from "../lib/rules";
import type { View } from "../lib/types";

/** Where scripts/copy-harper.mjs puts Harper's WebAssembly (bundled with the app, never downloaded). */
const HARPER_WASM_URL = "/harper/harper_wasm_bg.wasm";

const linter = lazyLinter(async (): Promise<Linter> => {
  // Loaded only when English is checked (about 1 s; it needs about 300 MB of memory).
  const { Dialect, LocalLinter, createBinaryModuleFromUrl } = await import("harper.js");
  const harper = new LocalLinter({ binary: createBinaryModuleFromUrl(HARPER_WASM_URL, "full"), dialect: Dialect.British });
  await harper.setup();
  await harper.importWords(himalayanWords());
  return { lint: (text: string) => harper.lint(text, { language: "plaintext" }) };
});

export function RulesWindow() {
  useEffect(() => {
    const runner = createRulesRunner({
      check: (text) => basicCheck(linter, text),
      send: (text: string, answer: BasicAnswer) => invoke("rules_result", { text, response: answer }),
    });
    let alive = true;
    invoke<View>("get_view").then((v) => alive && runner.onView(v)).catch(() => {});
    const off = listen<View>("assistant", (e) => runner.onView(e.payload));
    return () => {
      alive = false;
      void off.then((f) => f());
    };
  }, []);
  return null;
}
