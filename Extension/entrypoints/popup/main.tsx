import { render } from "preact";
import "../../src/ui/pages.css";
import { ask } from "../../src/ui/ask";
import { Popup } from "../../src/ui/Popup";

const root = document.getElementById("root");
if (root) render(<Popup ask={ask} />, root);
