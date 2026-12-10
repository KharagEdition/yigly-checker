// Chrome's built-in model (Gemini Nano) through the Prompt API, for the editor's English AI check.
//
// Measured 2026-11-18 (docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md §6): with the strict "minimal
// edits" prompt below, F0.5 about 71 against 83 for the server model, 1.4–2.6 s per text. So it is used
// only behind NEXT_PUBLIC_DEVICE_AI, only for English, only for short texts, and only when Chrome says the
// model is already on this device ("available"): this page never starts the 4 GB download itself.
// Anything else (no API, not available, an error, a timeout, an answer that rewrites the text) returns
// null and the editor asks the server as before.

import { correctionsFromFixedText, putBackFinalMark } from "./diff";
import type { Correction } from "@/lib/api-types";

/** The prompt of benchmark/research/english-oss/nano-minimal-prompt.txt (keep them the same). */
export const DEVICE_SYSTEM_PROMPT = `You are an English proofreader. Fix only real errors: spelling, grammar, wrong words, missing or wrong punctuation that makes the sentence incorrect.

Rules:
- Make the smallest change that fixes each error. Never rephrase, reorder or shorten correct text.
- Keep the writer's spelling variety (British or American), date and number formats, names and style.
- Do not add optional commas (Oxford comma, comma after a short opening phrase) and do not swap commas for semicolons.
- If the text is already correct, return it exactly as given.

Return only JSON: {"fixed_text": "<the corrected text>"}`;
/** Sent with every stored result, so answers of different prompts are never mixed up. */
export const DEVICE_PROMPT_VERSION = "min-1";
export const DEVICE_MODEL = "gemini-nano";
export const DEVICE_ENGINE = "chrome-prompt-api";

/** Longer texts go to the server: Nano took 5–9 s on the benchmark's longest cases. */
export const DEVICE_MAX_CHARS = 2000;
/** One check may take this long before the server is asked instead. */
export const DEVICE_TIMEOUT_MS = 12_000;
/** An answer that changes more than this share of the words is a rewrite, not a proofread: not used. */
export const MAX_CHANGED_SHARE = 0.4;
/** After a failure, the model is not tried again for this long (the server answers meanwhile). */
export const DEVICE_BACKOFF_MS = 10 * 60_000;

const RESPONSE_SCHEMA = { type: "object", properties: { fixed_text: { type: "string" } }, required: ["fixed_text"] };
const LANGUAGES = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

interface PromptSession {
  prompt(input: string, options?: { responseConstraint?: unknown; signal?: AbortSignal }): Promise<string>;
  clone?(options?: { signal?: AbortSignal }): Promise<PromptSession>;
  destroy?(): void;
}

/** The Prompt API as Chrome 138+ exposes it (`LanguageModel`), or the older `window.ai.languageModel`. */
interface LanguageModelApi {
  availability?(options?: unknown): Promise<string>;
  capabilities?(): Promise<{ available?: string }>;
  create(options?: Record<string, unknown>): Promise<PromptSession>;
}

export function findPromptApi(g: Record<string, unknown> = globalThis as unknown as Record<string, unknown>): LanguageModelApi | null {
  const current = g.LanguageModel as LanguageModelApi | undefined;
  if (current && typeof current.create === "function") return current;
  const legacy = (g.ai as { languageModel?: LanguageModelApi } | undefined)?.languageModel;
  if (legacy && typeof legacy.create === "function") return legacy;
  return null;
}

/** True only when the model is on this device now: "downloadable"/"downloading" do not count. */
export async function modelReady(api: LanguageModelApi): Promise<boolean> {
  try {
    if (api.availability) return (await api.availability(LANGUAGES)) === "available";
    if (api.capabilities) return (await api.capabilities()).available === "readily";
  } catch {
    /* unsupported options: not available */
  }
  return false;
}

export interface DeviceAnswer {
  /** The corrected text as the model gave it (final mark put back). */
  fixedText: string;
  corrections: Correction[];
  latencyMs: number;
}

export interface ChromeModelDeps {
  api?: () => LanguageModelApi | null;
  now?: () => number;
  timeoutMs?: number;
}

/**
 * The editor's on-device checker. `check` answers for an English text, or null (ask the server).
 * One base session with the system prompt is kept and cloned per check, so the prompt is read once.
 */
export function createChromeModel(deps: ChromeModelDeps = {}) {
  const getApi = deps.api ?? (() => findPromptApi());
  const now = deps.now ?? (() => Date.now());
  const timeoutMs = deps.timeoutMs ?? DEVICE_TIMEOUT_MS;
  let base: Promise<PromptSession | null> | null = null;
  let blockedUntil = 0;

  const fail = () => {
    blockedUntil = now() + DEVICE_BACKOFF_MS;
    base = null;
    return null;
  };

  async function openBase(api: LanguageModelApi): Promise<PromptSession | null> {
    if (!(await modelReady(api))) return null;
    const initialPrompts = [{ role: "system", content: DEVICE_SYSTEM_PROMPT }];
    try {
      // temperature 0 / topK 1 for repeatable answers; web pages may not be allowed to set them.
      return await api.create({ ...LANGUAGES, initialPrompts, temperature: 0, topK: 1 });
    } catch {
      return await api.create({ ...LANGUAGES, initialPrompts });
    }
  }

  async function check(text: string): Promise<DeviceAnswer | null> {
    if (!text.trim() || text.length > DEVICE_MAX_CHARS || /[ༀ-࿿]/.test(text) || now() < blockedUntil) return null;
    const api = getApi();
    if (!api) return null;
    const started = now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let session: PromptSession | null = null;
    let cloned = false;
    try {
      base ??= openBase(api).catch(() => null);
      const b = await base;
      if (!b) {
        base = null; // not on this device (yet): asked again next time, cheaply
        blockedUntil = now() + DEVICE_BACKOFF_MS;
        return null;
      }
      // A fresh conversation per check: the base must not remember earlier texts.
      session = b.clone ? await b.clone({ signal: controller.signal }) : await openBase(api);
      cloned = true;
      if (!session) return fail();
      const raw = await session.prompt(`Check and correct this text:\n${text}`, { responseConstraint: RESPONSE_SCHEMA, signal: controller.signal });
      let fixed: unknown;
      try {
        fixed = (JSON.parse(raw) as { fixed_text?: unknown }).fixed_text;
      } catch {
        return fail();
      }
      if (typeof fixed !== "string" || !fixed.trim()) return fail();
      const fixedText = putBackFinalMark(text, fixed);
      const diff = correctionsFromFixedText(text, fixedText);
      if (!diff || diff.changedShare > MAX_CHANGED_SHARE) return null; // a rewrite: the server answers this one
      return { fixedText, corrections: diff.corrections, latencyMs: Math.max(0, Math.round(now() - started)) };
    } catch {
      return fail();
    } finally {
      clearTimeout(timer);
      if (cloned) session?.destroy?.();
    }
  }

  return { check };
}

export type ChromeModel = ReturnType<typeof createChromeModel>;
