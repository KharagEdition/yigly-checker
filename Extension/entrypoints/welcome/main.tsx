import { render } from "preact";
import "../../src/ui/pages.css";
import { ask } from "../../src/ui/ask";
import { initLang } from "../../src/ui/env";
import { Welcome } from "../../src/ui/Welcome";

void initLang().then(() => {
  const root = document.getElementById("root");
  if (root) render(<Welcome ask={ask} />, root);
});
