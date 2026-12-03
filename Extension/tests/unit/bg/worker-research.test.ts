// The "Help improve Yigly" choice: the worker's two page-only actions and what they answer.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ApiClient, ENDPOINTS } from "../../../src/bg/api";
import { tokens } from "../../../src/bg/tokens";
import { allowedSender, parseWorkerRequest, researchConsentFrom } from "../../../src/bg/wire";
import { createWorker } from "../../../src/bg/worker";

beforeEach(() => fakeBrowser.reset());

function setup() {
  const api = new ApiClient("https://api.test.invalid", tokens);
  const call = vi.spyOn(api, "call");
  const worker = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "" });
  return { worker, call };
}

const BASE = "chrome-extension://abc/";

describe("research consent messages", () => {
  it("parses get, and set with a strict boolean only", () => {
    expect(parseWorkerRequest({ action: "getResearchConsent", extra: 1 })).toEqual({ action: "getResearchConsent" });
    expect(parseWorkerRequest({ action: "setResearchConsent", on: true })).toEqual({ action: "setResearchConsent", on: true });
    expect(parseWorkerRequest({ action: "setResearchConsent", on: false })).toEqual({ action: "setResearchConsent", on: false });
    for (const on of [undefined, "true", 1, null, {}]) {
      expect(parseWorkerRequest({ action: "setResearchConsent", on })).toBeNull();
    }
  });

  it("is page-only: a content script cannot read or change it", () => {
    for (const req of [{ action: "getResearchConsent" as const }, { action: "setResearchConsent" as const, on: true }]) {
      expect(allowedSender(req, { url: `${BASE}options.html` }, BASE)).toBe(true);
      expect(allowedSender(req, { url: "https://example.com/" }, BASE)).toBe(false);
      expect(allowedSender(req, {}, BASE)).toBe(false);
    }
  });
});

describe("researchConsentFrom", () => {
  it("adult with research on", () => {
    expect(researchConsentFrom({ ageGroup: "25_34", consent: { research: true } })).toEqual({ research: true, locked: false });
  });
  it("adult with research off", () => {
    expect(researchConsentFrom({ ageGroup: "25_34", consent: { research: false } })).toEqual({ research: false, locked: false });
  });
  it("under-18 is off and locked, even if the profile says on", () => {
    expect(researchConsentFrom({ ageGroup: "under_18", consent: { research: true } })).toEqual({ research: false, locked: true });
  });
  it("no profile yet: off, not locked", () => {
    expect(researchConsentFrom(null)).toEqual({ research: false, locked: false });
    expect(researchConsentFrom(undefined)).toEqual({ research: false, locked: false });
    expect(researchConsentFrom({ ageGroup: "25_34" })).toEqual({ research: false, locked: false });
  });
});

describe("worker research consent", () => {
  it("reads the profile and answers only research and locked", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { profile: { ageGroup: "35_44", country: "IN", consent: { research: true, analytics: true } } } });
    expect(await worker.handle({ action: "getResearchConsent" })).toEqual({ ok: true, data: { research: true, locked: false } });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.profile, "GET");
  });

  it("saves only consent.research with PUT", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { profile: { ageGroup: "35_44", consent: { research: false } } } });
    expect(await worker.handle({ action: "setResearchConsent", on: false })).toEqual({ ok: true, data: { research: false, locked: false } });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.profile, "PUT", { consent: { research: false } });
  });

  it("passes errors through (signed out hides the switch)", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: false, error: { kind: "signed_out" } });
    expect(await worker.handle({ action: "getResearchConsent" })).toEqual({ ok: false, error: { kind: "signed_out" } });
  });
});
