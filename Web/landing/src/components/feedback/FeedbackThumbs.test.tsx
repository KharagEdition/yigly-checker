import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Profile } from "@/lib/api-types";

// DATA-2: a bare 👍 / closed 👎 sends the user's text only when the profile allows it.

vi.mock("@/lib/config", () => ({ API_BASE_URL: "http://localhost:9" }));
vi.mock("@/lib/auth", () => ({ getAccessToken: () => null }));
vi.mock("./feedback.css", () => ({}));
vi.mock("@/lib/i18n", () => ({ useT: () => (k: string) => k }));
let profile: Profile | null = null;
vi.mock("@/lib/profile-store", () => ({ currentProfile: () => profile }));

import { FeedbackThumbs } from "./FeedbackThumbs";
import { ratingFields, ratingMayIncludeText } from "@/lib/feedback";

const target = {
  feature: "tone" as const,
  requestId: "req-1",
  model: "m",
  inputText: "my private paragraph",
  outputText: "the rewritten paragraph",
  documentId: "doc-1",
  documentTitle: "Letter to my doctor",
  suggestions: [{ original: "a", replacement: "b", type: "grammar", status: "accepted" as const }],
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  profile = null;
  fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { id: "f1" } }) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function feedbackBody(): Record<string, unknown> {
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/v1/feedback"));
  expect(call).toBeTruthy();
  return JSON.parse(call![1].body as string);
}

describe("ratingMayIncludeText", () => {
  it("only for a signed-in adult with research consent", () => {
    expect(ratingMayIncludeText(null)).toBe(false);
    expect(ratingMayIncludeText({})).toBe(false);
    expect(ratingMayIncludeText({ consent: { research: false } })).toBe(false);
    expect(ratingMayIncludeText({ ageGroup: "under_18", consent: { research: true } })).toBe(false);
    expect(ratingMayIncludeText({ ageGroup: "25_34", consent: { research: true } })).toBe(true);
  });

  it("ratingFields keeps the metadata and drops every piece of text", () => {
    const f = ratingFields(target, null);
    expect(f).toMatchObject({ feature: "tone", requestId: "req-1", model: "m", documentId: "doc-1" });
    expect(f.inputText).toBeUndefined();
    expect(f.outputText).toBeUndefined();
    expect(f.documentTitle).toBeUndefined();
    expect(f.suggestions).toBeUndefined();
  });
});

describe("FeedbackThumbs 👍", () => {
  it("signed out: posts the rating without the text", () => {
    render(<FeedbackThumbs target={{ ...target, requestId: "req-a" }} />);
    fireEvent.click(screen.getByLabelText("feedback.up"));
    const body = feedbackBody();
    expect(body.rating).toBe("up");
    expect(body.requestId).toBe("req-a");
    expect(body).not.toHaveProperty("inputText");
    expect(body).not.toHaveProperty("outputText");
    expect(body).not.toHaveProperty("documentTitle");
    expect(body).not.toHaveProperty("suggestions");
  });

  it("under 18 with research on: still no text", () => {
    profile = { ageGroup: "under_18", consent: { analytics: true, marketing: false, research: true } };
    render(<FeedbackThumbs target={{ ...target, requestId: "req-b" }} />);
    fireEvent.click(screen.getByLabelText("feedback.up"));
    expect(feedbackBody()).not.toHaveProperty("inputText");
  });

  it("adult who turned research on: the text is included", () => {
    profile = { ageGroup: "25_34", consent: { analytics: true, marketing: false, research: true } };
    render(<FeedbackThumbs target={{ ...target, requestId: "req-c" }} />);
    fireEvent.click(screen.getByLabelText("feedback.up"));
    const body = feedbackBody();
    expect(body.inputText).toBe("my private paragraph");
    expect(body.outputText).toBe("the rewritten paragraph");
  });
});
