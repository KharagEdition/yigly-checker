// Instant check harness: the website editor's review with "Check while I type" on (see vite.config.mts).
// Shows every suggestion with where it came from (rules on this device, or the AI mock), for a browser test.
import React from "react";
import { createRoot } from "react-dom/client";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { API_BASE_URL } from "@/lib/config";
import { LocaleProvider } from "@/lib/i18n";
import { Highlights } from "@/components/editor/highlights";
import { useReview } from "@/components/editor/useReview";
import "../../src/app/writing/editor.css";

if (!API_BASE_URL.startsWith("http://127.0.0.1:")) throw new Error(`Harness API is ${API_BASE_URL}, not the local mock`);
sessionStorage.setItem("yigly_access_token", "premium-token");

function Harness() {
  const editor = useEditor({ immediatelyRender: false, extensions: [StarterKit, Highlights], content: "", editorProps: { attributes: { spellcheck: "false", "data-testid": "editor" } } });
  const review = useReview(editor, { maxChars: null, onCharged: (n) => console.log("[harness] charged", n), onRunFinished: () => {}, enabled: true, auto: true, failedMessage: "failed", uid: null });
  return (
    <div className="yg" style={{ display: "block", padding: 24 }}>
      <div className="yg-editor" style={{ border: "1px solid #ccc", minHeight: 120 }}>
        <EditorContent editor={editor} />
      </div>
      <p data-testid="status">status: {review.status}</p>
      <button data-testid="check-now" onClick={() => review.checkNow()}>Check now</button>
      <ul data-testid="issues">
        {review.issues.map((i) => (
          <li key={i.id} data-basic={i.basic ? "1" : "0"} data-original={i.original} data-suggestion={i.suggestion}>
            [{i.basic ? "rules" : "ai"}] “{i.original}” → “{i.suggestion}” <button onClick={() => review.accept(i.id)}>accept</button>{" "}
            <button onClick={() => review.dismiss(i.id)}>dismiss</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <LocaleProvider>
    <Harness />
  </LocaleProvider>,
);
