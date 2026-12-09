import { render } from "preact";
import "../../src/ui/pages.css";
import { ask } from "../../src/ui/ask";
import { activeSite, initLang, openOptions, settingsStore } from "../../src/ui/env";
import { Popup } from "../../src/ui/Popup";

void initLang().then(() => {
  const root = document.getElementById("root");
  if (root) render(<Popup ask={ask} settings={settingsStore} site={activeSite} openOptions={openOptions} />, root);
});
