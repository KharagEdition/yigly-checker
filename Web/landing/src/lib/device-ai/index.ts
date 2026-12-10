// The editor's on-device AI check (behind NEXT_PUBLIC_DEVICE_AI, lib/config.ts DEVICE_AI_ENABLED):
// English text goes to Chrome's built-in model when it is on this device; what it was asked and answered
// is sent to the server (results-queue.ts). useReview asks `check` first and the server when it gives null.

import { apiClient } from "@/lib/api-client";
import { createChromeModel, DEVICE_ENGINE, DEVICE_MODEL, DEVICE_PROMPT_VERSION, type DeviceAnswer } from "./chrome-model";
import { createResultsQueue, type DeviceAiItem } from "./results-queue";

export type { DeviceAnswer } from "./chrome-model";
export { DEVICE_MODEL } from "./chrome-model";

export interface DeviceAi {
  /** The model's answer for an English text, or null: ask the server. */
  check(text: string): Promise<DeviceAnswer | null>;
  /** Keeps what was asked and answered for the server (sent now when online, later when not). */
  record(text: string, answer: DeviceAnswer, trigger: DeviceAiItem["trigger"]): void;
  /** Signed out or another account: drop what waits. */
  forget(): void;
}

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || undefined;

/** The editor's field id, as the rules upload uses (lib/rulesUpload.ts EDITOR_FIELD_ID). */
const FIELD_ID = "editor";

/** Toward the server's characters-per-correction limit (device-ai.schema maxFixChars). */
const MAX_FIX_CHARS = 500;

export function createWebDeviceAi(uid: () => string | null): DeviceAi {
  const model = createChromeModel();
  const queue = createResultsQueue({ uid, appVersion: APP_VERSION, send: (batch) => apiClient.uploadDeviceAiResults(JSON.stringify(batch)) });
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => void queue.flush());
    // Anything left from an earlier visit (offline then).
    setTimeout(() => void queue.flush(), 3000);
  }
  return {
    check: (text) => model.check(text),
    record(text, answer, trigger) {
      const item: DeviceAiItem = {
        text,
        language: "en",
        model: DEVICE_MODEL,
        engine: DEVICE_ENGINE,
        promptVersion: DEVICE_PROMPT_VERSION,
        fieldId: FIELD_ID,
        trigger,
        fixedText: answer.fixedText.length <= 6000 ? answer.fixedText : null,
        corrections: answer.corrections
          .filter((c) => c.original.length <= MAX_FIX_CHARS && c.replacement.length <= MAX_FIX_CHARS)
          .slice(0, 200)
          .map((c) => ({ start: c.start_index, end: c.end_index, original: c.original, replacement: c.replacement, errorType: c.error_type })),
        latencyMs: Math.min(answer.latencyMs, 600_000),
        checkedAt: new Date().toISOString(),
      };
      void queue.add(item).catch(() => undefined);
    },
    forget: () => queue.forget(),
  };
}
