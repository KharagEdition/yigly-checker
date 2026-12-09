import { render } from "preact";
import { browser } from "wxt/browser";
import "../../src/ui/pages.css";
import { createDictionaryAccess, createDictionaryReader } from "../../src/dictionary";
import { applyToDocument, resolveLang, setLang } from "../../src/i18n";
import { ask } from "../../src/ui/ask";
import { initLang, settingsStore } from "../../src/ui/env";
import { Options } from "../../src/ui/Options";

const root = document.getElementById("root");
// The personal dictionary: read from storage.local, changed through the worker.
const dictionary = createDictionaryAccess(ask, createDictionaryReader(browser.storage.local, browser.storage.onChanged));
const draw = () => {
  if (root) render(<Options settings={settingsStore} onLangChange={relang} dictionary={dictionary} ask={ask} />, root);
};
// A new language takes effect at once: re-render everything with it.
const relang = (lang: "auto" | "en" | "bo") => {
  setLang(resolveLang(lang, navigator.languages));
  applyToDocument(document);
  if (root) render(null, root);
  draw();
};
void initLang().then(draw);
