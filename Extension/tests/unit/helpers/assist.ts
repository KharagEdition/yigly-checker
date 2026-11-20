// A SelectionAssist on a real jsdom <textarea> with the real TextareaAdapter (jsdom has no layout,
// so rectangles are empty; everything else is the code the extension runs). The worker is a fake
// that records every request and answers with `answer`.
import { vi } from "vitest";
import { TextareaAdapter } from "../../../src/adapters/textarea";
import type { WorkerRequest, WorkerResult } from "../../../src/bg/wire";
import { SelectionAssist, type AssistHost } from "../../../src/content/assist";
import { DEFAULT_SETTINGS, type Settings } from "../../../src/settings";

export const trusted = { isTrusted: true } as MouseEvent;

export type Answer = (req: WorkerRequest) => WorkerResult<unknown> | Promise<WorkerResult<unknown>>;

export function assistOn(text: string, answer: Answer, settings: Partial<Settings> = {}) {
  const ta = document.createElement("textarea");
  document.body.appendChild(ta);
  ta.value = text;
  const adapter = new TextareaAdapter(ta);
  const asks: WorkerRequest[] = [];
  const openPlans = vi.fn();
  let writing = false;
  const s: Settings = { ...DEFAULT_SETTINGS, ...settings };
  const host: AssistHost = {
    doc: document,
    ask: (async (req: WorkerRequest) => {
      asks.push(req);
      return answer(req);
    }) as AssistHost["ask"],
    field: () => ({ el: ta, adapter }),
    settings: () => s,
    schedule: () => {},
    openPlans,
    setWriting: (on) => {
      writing = on;
    },
  };
  const assist = new SelectionAssist(host, 0);
  /** The user selects [start, end) and the selection settles. */
  const select = async (start: number, end: number, direction: "forward" | "backward" = "forward") => {
    ta.focus();
    ta.setSelectionRange(start, end, direction);
    assist.selectionChanged();
    await flush();
  };
  /** The user types: the field changes and the controller reports the input. */
  const type = (value: string) => {
    ta.value = value;
    assist.input(false);
  };
  const view = () => assist.view({ x: 0, y: 0, width: 1024, height: 768 });
  return { ta, adapter, assist, asks, openPlans, settings: s, select, type, view, isWriting: () => writing, cleanup: () => ta.remove() };
}

/** Lets promises, zero timers and the adapter's settle frame run. */
export async function flush(times = 8): Promise<void> {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 5));
}
