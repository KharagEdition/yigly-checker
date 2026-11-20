// Selection assist harness: the website editor's selection assist on a page of its own (see vite.config.mts).
// ?plan=free shows the Free/Starter behaviour. ?token=free with the Premium plan is a plan that changed
// without the page knowing: the mock API answers 403 PREMIUM_REQUIRED.
import React from "react";
import { createRoot } from "react-dom/client";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { API_BASE_URL } from "@/lib/config";
import { LocaleProvider } from "@/lib/i18n";
import { useCloseOnOutsideClick } from "@/lib/selection-prefs";
import { Highlights } from "@/components/editor/highlights";
import { SelectionHighlight } from "@/components/editor/selection/highlight";
import { useSelectionAssist } from "@/components/editor/selection/useSelectionAssist";
import { SelectionAssistView } from "@/components/editor/selection/SelectionAssist";
import "../../src/app/writing/editor.css";

// Never run against a real API: the requests must go to the local mock.
if (!API_BASE_URL.startsWith("http://127.0.0.1:")) throw new Error(`Harness API is ${API_BASE_URL}, not the local mock`);

const plan = new URLSearchParams(location.search).get("plan") === "free" ? "free" : "premium";
const token = new URLSearchParams(location.search).get("token") === "free" ? "free" : plan;
sessionStorage.setItem("yigly_access_token", `${token}-token`);

const CONTENT = "<p>i has a apple and she dont know.</p><p>Teh second paragraph has a error in it.</p><p>A third line to select acros.</p>";

function Harness() {
  const editor = useEditor({ immediatelyRender: false, extensions: [StarterKit, Highlights, SelectionHighlight], content: CONTENT, editorProps: { attributes: { spellcheck: "false" } } });
  const [closeOutside, setCloseOutside] = useCloseOnOutsideClick();
  const assist = useSelectionAssist(editor, {
    isPremium: plan === "premium",
    onCharged: (n) => console.log("[harness] charged", n),
    onRunFinished: () => {},
    refreshPlan: () => console.log("[harness] refresh plan"),
    closeOnOutsideClick: closeOutside,
    failedMessage: "Something went wrong. Please try again.",
    voiceSample: "",
    choice: { rewrite: "simple", translate: "tibetan", humanize: "natural" },
  });
  return (
    <div className="yg" style={{ height: "100dvh", display: "block" }}>
      <header className="yg-top">
        <b data-testid="plan">Plan: {plan}</b>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={closeOutside} onChange={(e) => setCloseOutside(e.target.checked)} /> Close when I click outside
        </label>
      </header>
      <section className="yg-doc" style={{ padding: 24 }}>
        <div className="yg-page">
          <div className="yg-editor">
            <EditorContent editor={editor} />
          </div>
        </div>
      </section>
      {editor && <SelectionAssistView editor={editor} assist={assist} isPremium={plan === "premium"} voiceSample="" translateTo="tibetan" />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <LocaleProvider>
    <Harness />
  </LocaleProvider>,
);
