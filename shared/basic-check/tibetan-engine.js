// The one place the clients import backend code (extension, web app, desktop): the Tibetan rule engine and the Tibetan word diff,
// read from the backend's own files (one source of truth, nothing copied). Each client's bundler
// (Vite through WXT and Vitest in the extension, Next.js on the website) compiles them in.
//
// This is a .js file on purpose: the backend is type-checked with its own tsconfig (backend/), and the
// clients' stricter ones (noUncheckedIndexedAccess) would report hundreds of errors in code that is
// correct under the backend's settings. tibetan-engine.d.ts declares the part used here; the unit tests
// (Extension/tests/unit/bg/tibetan.test.ts) run the real engine, so a change in these functions shows there.
export { detectRuleFindings, runTibetanRules, flagsForOriginal } from "../../backend/src/utils/tibetan/engine";
export { computeCorrections } from "../../backend/src/utils/grammar-diff";
export { isTibetan } from "../../backend/src/utils/language.detector";
