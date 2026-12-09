// Fixture: a real Quill editor (BSD-3-Clause). Dev-only, bundled by tests/e2e/build.mjs.
import Quill from "quill";

const quill = new Quill("#ed", { theme: undefined });
const out = document.getElementById("model")!;
quill.on("text-change", () => {
  out.textContent = quill.getText().replace(/\n$/, "");
});
