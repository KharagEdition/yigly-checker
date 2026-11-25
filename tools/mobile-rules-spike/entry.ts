// The one-file Tibetan rules bundle a phone would run in an embedded JS engine (QuickJS on Android,
// JavaScriptCore on iOS). It exposes a JSON-in/JSON-out API so the host (Kotlin/Swift) passes one
// string and reads one string: no objects cross the bridge.
//
//   YiglyRules.split(text)        -> JSON of splitByScript(text)
//   YiglyRules.tibetanCheck(text) -> JSON of tibetanBasicCheck(text)
//
// Spike only (docs/ai-models/MOBILE-RULES-SPIKE.md). Built by build.mjs.
import { splitByScript } from "../../shared/basic-check/split";
import { tibetanBasicCheck } from "../../shared/basic-check/tibetan";

const api = {
  split: (text: string): string => JSON.stringify(splitByScript(text)),
  tibetanCheck: (text: string): string => JSON.stringify(tibetanBasicCheck(text)),
};

(globalThis as unknown as { YiglyRules: typeof api }).YiglyRules = api;
