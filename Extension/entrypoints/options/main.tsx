import { render } from "preact";
import "../../src/ui/pages.css";
import { applyToDocument, resolveLang, setLang } from "../../src/i18n";
import { initLang, settingsStore } from "../../src/ui/env";
import { Options } from "../../src/ui/Options";

const root = document.getElementById("root");
const draw = () => {
  if (root) render(<Options settings={settingsStore} onLangChange={relang} />, root);
};
// A new language takes effect at once: re-render everything with it.
const relang = (lang: "auto" | "en" | "bo") => {
  setLang(resolveLang(lang, navigator.languages));
  applyToDocument(document);
  if (root) render(null, root);
  draw();
};
void initLang().then(draw);
