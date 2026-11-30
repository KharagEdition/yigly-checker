// The instant check of the desktop app: grammar rules on this device (Harper for English, the Tibetan
// rules for Tibetan, never mixed), run in a hidden window (label "rules"). It watches the live view,
// and shortly after the field's text changes it checks the text and hands the answer to the Rust
// session (`rules_result`), which shows the fixes until the AI check answers. No text leaves the
// device; nothing is stored.
//
// The rules are the shared code (shared/basic-check/), the same as the extension and the web editor.

import type { BasicAnswer } from "../../../shared/basic-check/basic";
import { importDictionaryWords, type HarperWordList } from "../../../shared/basic-check/harper-words";
import type { View } from "./types";

/** Pause after the last change before the rules read the text (they are free and local). */
export const RULES_PAUSE_MS = 400;

export interface RulesDeps {
  check: (text: string) => Promise<BasicAnswer>;
  send: (text: string, answer: BasicAnswer) => Promise<unknown>;
  pauseMs?: number;
}

/**
 * Decides when to run the rules. `onView` is called with every view the core broadcasts. The rules
 * are free and local, so they run whenever the text changes, whether auto-check (the AI check while
 * typing) is on or off. Nothing runs while signed out, for an empty field (the per-app off switch
 * and the global pause empty it), or once the AI has checked the text. A text is read once while it
 * stays in the field; when it comes back after another text (A, B, A) it is read again, as the
 * fixes for it went when the text changed.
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
      // Only an answer that was handed over counts: if the text changed or the user signed out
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
      // Another text (an edit, another field, an empty field): the fixes for `done` are gone, so
      // it is read again when it comes back.
      if (text !== done) done = "";
      const wanted = !!view?.signedIn && !!text.trim() && s?.checkedText !== text && text !== done;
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

type ImportWords = (harper: HarperWordList, words: readonly string[], previous: readonly string[]) => Promise<void>;

/**
 * The user's personal dictionary in the rules window: the words each check filters with
 * (`basicCheck(…, words)`), and Harper's word list kept in step (`importDictionaryWords`; a removal
 * clears and re-imports, as harper.js cannot remove one word). The list comes from the core
 * (`dictionary_list` at start, the `dictionary` event on each change) and stays in this window.
 */
export function createWordList(importWords: ImportWords = importDictionaryWords) {
  let words: string[] = [];
  let harper: HarperWordList | null = null;
  let imported: string[] = [];
  let chain: Promise<void> = Promise.resolve();
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((w, i) => w === b[i]);
  // One import at a time, always towards the latest list.
  const follow = () => {
    chain = chain
      .then(async () => {
        if (!harper || same(words, imported)) return;
        const want = words;
        await importWords(harper, want, imported);
        imported = want;
      })
      .catch(() => {
        // Harper is a second guard (basicCheck's filter is the first): try again on the next change.
      });
    return chain;
  };
  return {
    words: (): readonly string[] => words,
    set(next: readonly string[]) {
      words = [...next];
      return follow();
    },
    /** Harper is ready (its Himalayan words imported): give it the user's words too. */
    attach(h: HarperWordList) {
      harper = h;
      imported = [];
      return follow();
    },
  };
}
