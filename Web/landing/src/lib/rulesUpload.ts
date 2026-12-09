// The web editor's rules results upload (owner decision 2026-12-02, shared/basic-check/rules-upload.ts):
// when the user is signed in and online, the FINAL text the instant check read on this device is sent
// with the rules' results to POST /v1/rules/results, so the server can compare rules with the AI.
// Offline or signed out: nothing is sent and nothing is kept for later. Never one upload per pause:
// the shared uploader sends a field's text only once it settles (idle time, blur, AI check, accept, close).
//
// The instant check reads one paragraph at a time; the uploader wants the field's whole text with one
// answer. `composeAnswer` joins the paragraphs' answers into one, in document order.

import { apiClient } from "./api-client";
import { createRulesUploader, type RulesUploadBatch, type RulesUploader } from "../../../../shared/basic-check/rules-upload";
import type { BasicAnswer } from "../../../../shared/basic-check/basic";

/** The editor's field id: opaque and the same for every document (never a title or URL). */
export const EDITOR_FIELD_ID = "editor";

/** A body larger than this is sent without keepalive (browsers refuse keepalive bodies over 64 KB). */
const KEEPALIVE_MAX_BYTES = 60_000;
/** As analytics.ts APP_VERSION (read here so this module does not load analytics). */
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0";

/** Sends one batch with the user's token; keepalive so a send on pagehide still reaches the server. */
export async function sendRulesBatch(batch: RulesUploadBatch): Promise<void> {
  const body = JSON.stringify(batch);
  const keepalive = new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES;
  await apiClient.uploadRulesResults(body, keepalive);
}

export interface WebRulesUploaderDeps {
  /** The editor has a signed-in user (AuthContext). Without a token the server refuses; that is ignored. */
  isSignedIn: () => boolean;
  send?: (batch: RulesUploadBatch) => Promise<unknown>;
  isOnline?: () => boolean;
  idleMs?: number;
}

/** The shared uploader with the web app's platform, version, token and network state. */
export function createWebRulesUploader(deps: WebRulesUploaderDeps): RulesUploader {
  return createRulesUploader({
    platform: "web",
    appVersion: APP_VERSION,
    send: deps.send ?? sendRulesBatch,
    isOnline: deps.isOnline ?? (() => typeof navigator === "undefined" || navigator.onLine !== false),
    isSignedIn: deps.isSignedIn,
    ...(deps.idleMs !== undefined ? { idleMs: deps.idleMs } : {}),
  });
}

/**
 * One answer for the paragraphs `texts` (in document order) joined by line breaks, from each
 * paragraph's own answer (offsets moved to the joined text). Paragraphs without an answer are left out:
 * only text the rules read is sent.
 */
export function composeAnswer(texts: readonly string[], answers: ReadonlyMap<string, BasicAnswer>): BasicAnswer | null {
  const parts: string[] = [];
  const corrections: BasicAnswer["corrections"] = [];
  const possibleIssues: NonNullable<BasicAnswer["possibleIssues"]> = [];
  let at = 0;
  for (const text of texts) {
    const answer = answers.get(text);
    if (!answer || !text.trim()) continue;
    const shift = <T extends { start_index?: number; end_index?: number }>(c: T): T =>
      typeof c.start_index === "number" && typeof c.end_index === "number" ? { ...c, start_index: c.start_index + at, end_index: c.end_index + at } : c;
    for (const c of answer.corrections ?? []) corrections.push(shift(c));
    for (const p of answer.possibleIssues ?? []) possibleIssues.push(shift(p));
    parts.push(text);
    at += text.length + 1;
  }
  if (!parts.length) return null;
  return { original: parts.join("\n"), corrections, possibleIssues };
}
