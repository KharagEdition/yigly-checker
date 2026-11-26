// The one-file rules bundle the phones run in an embedded JS engine (QuickJS on Android, later
// JavaScriptCore on iOS). JSON in, JSON out: the host passes one string and reads one string, so no
// objects cross the bridge. Built by build.mjs into shared/rules-bundle/yigly-rules.min.js.
//
//   YiglyRules.split(text)             -> JSON of splitByScript(text)
//   YiglyRules.tibetanQuickCheck(text) -> JSON of tibetanQuickCheck(text): { original, corrections, possibleIssues }
import { splitByScript } from "../../shared/basic-check/split";
import { tibetanQuickCheck } from "../../shared/basic-check/quick";

const api = {
  split: (text: string): string => JSON.stringify(splitByScript(text)),
  tibetanQuickCheck: (text: string): string => JSON.stringify(tibetanQuickCheck(text)),
};

(globalThis as unknown as { YiglyRules: typeof api }).YiglyRules = api;
