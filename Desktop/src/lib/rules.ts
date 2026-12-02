// The instant check of the desktop app: grammar rules on this device (Harper for English, the Tibetan
// rules for Tibetan, never mixed), run in a hidden window (label "rules"). It watches the live view,
// and shortly after the field's text changes it checks the text and hands the answer to the Rust
// session (`rules_result`), which shows the fixes until the AI check answers. Checking needs no
// network. While signed in and online, the FINAL text of a field the rules read, with the rules'
// results, is sent to Yigly once it settles (createUploadWatcher below; owner decision 2026-12-02, so
// rules and AI results can be compared): never each pause while typing, only changed paragraphs, and
// offline or signed out nothing is sent or kept for later. Nothing is stored on this device.
//
// The rules are the shared code (shared/basic-check/), the same as the extension and the web editor.

import type { BasicAnswer } from "../../../shared/basic-check/basic";
import { importDictionaryWords, type HarperWordList } from "../../../shared/basic-check/harper-words";
import type { RulesUploader, UploadTrigger } from "../../../shared/basic-check/rules-upload";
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

/**
 * Feeds the shared rules uploader (shared/basic-check/rules-upload.ts) from the core's views: `read`
 * after each rules answer the core took, `onView` with every view. A field's final text settles
 * when the user leaves the field or the app ('blur': the view's field id changes or goes), closes
 * the card ('close'), when an AI check of the text the rules read starts ('ai_check'), or when Yigly
 * writes into the field (a fix accepted, 'accept'); else 12 s after the last read ('idle', in the
 * uploader). Signed out, everything pending is dropped. The core sends it (`upload_rules_results`),
 * and only for fields in apps Yigly is still on for (rules_upload.rs).
 */
export function createUploadWatcher(uploader: Pick<RulesUploader, "update" | "settle" | "forget">) {
  let last: View | null = null;
  /** The text the rules last read in the current field (the uploader's pending text). */
  let read = "";
  const settle = (fieldId: string, trigger: UploadTrigger) => {
    read = "";
    void uploader.settle(fieldId, trigger).catch(() => {});
  };
  return {
    signedIn: () => !!last?.signedIn,
    /** The core took the rules' answer for `text` (rules_result said yes). */
    read(text: string, answer: BasicAnswer) {
      const id = last?.fieldId;
      // Only while the field still holds it: an answer for another field's text is not this one's.
      if (!last?.signedIn || !id || last.session.text !== text) return;
      read = text;
      uploader.update(id, text, answer);
    },
    onView(view: View | null) {
      const prev = last;
      last = view;
      if (!view?.signedIn) {
        read = "";
        uploader.forget();
        return;
      }
      if (!prev?.signedIn) return;
      const was = prev.fieldId ?? null;
      const now = view.fieldId ?? null;
      if (was && was !== now) {
        settle(was, "blur");
        return;
      }
      if (!now) return;
      if (prev.cardOpen && !view.cardOpen) {
        settle(now, "close");
      } else if (prev.session.status !== "checking" && view.session.status === "checking" && read && read === view.session.text) {
        settle(now, "ai_check");
      } else if (view.session.text !== prev.session.text && view.session.undoText != null && view.session.undoText === prev.session.text) {
        // Yigly wrote into the field (a fix accepted, Accept all, a rewrite used).
        settle(now, "accept");
      }
    },
  };
}
