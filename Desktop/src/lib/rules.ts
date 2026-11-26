// The instant check of the desktop app: grammar rules on this device (Harper for English, the Tibetan
// rules for Tibetan, never mixed), run in a hidden window (label "rules"). It watches the live view,
// and shortly after the field's text changes it checks the text and hands the answer to the Rust
// session (`rules_result`), which shows the fixes until the AI check answers. No text leaves the
// device; nothing is stored.
//
// The rules are the shared code (shared/basic-check/), the same as the extension and the web editor.

import type { BasicAnswer } from "../../../shared/basic-check/basic";
import type { View } from "./types";

/** Pause after the last change before the rules read the text (they are free and local). */
export const RULES_PAUSE_MS = 400;

export interface RulesDeps {
  check: (text: string) => Promise<BasicAnswer>;
  send: (text: string, answer: BasicAnswer) => Promise<unknown>;
  pauseMs?: number;
}

/**
 * Decides when to run the rules. `onView` is called with every view the core broadcasts. A text is
 * read once; nothing runs while auto-check is off, for an empty field, or once the AI has checked it.
 */
export function createRulesRunner(deps: RulesDeps) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let done = "";
  let pending = "";
  /** The text being checked or handed over now: views broadcast meanwhile do not start it again. */
  let running = "";
  const run = async (text: string) => {
    running = text;
    try {
      const answer = await deps.check(text);
      // Only an answer that was handed over counts: if the text changed or auto-check went off
      // meanwhile, the next view decides again.
      if (pending !== text) return;
      await deps.send(text, answer);
      done = text;
    } catch {
      // Harper could not load: the AI check still works. Try again on the next change.
    } finally {
      if (running === text) running = "";
    }
  };
  return {
    onView(view: View | null) {
      const s = view?.session;
      const text = s?.text ?? "";
      const wanted = !!view?.autoCheck && !!text.trim() && s?.checkedText !== text && text !== done;
      if (!wanted) {
        if (text !== pending && timer) {
          clearTimeout(timer);
          timer = null;
        }
        pending = wanted ? text : "";
        return;
      }
      if (text === pending && timer) return;
      if (text === running) {
        // Back to the text being checked now (A → B → A): its answer is the one to hand over, and
        // the run queued for the other text is not needed.
        pending = text;
        if (timer) clearTimeout(timer);
        timer = null;
        return;
      }
      pending = text;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void run(text);
      }, deps.pauseMs ?? RULES_PAUSE_MS);
    },
  };
}
