import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

// DATA-2: a bare 👍, or a 👎 whose form was closed, never sends the user's text; sending the
// "What went wrong?" form still does (the form says so, and the server keeps text only then).

vi.mock("@/lib/config", () => ({ API_BASE_URL: "http://localhost:9" }));
vi.mock("@/lib/auth", () => ({ getAccessToken: () => null }));
vi.mock("./feedback.css", () => ({}));
vi.mock("@/lib/i18n", () => ({ useT: () => (k: string) => k, useLocale: () => ({ locale: "en", t: (k: string) => k }) }));

import { FeedbackThumbs } from "./FeedbackThumbs";
import { ratingFields } from "@/lib/feedback";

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

const TEXT_FIELDS = ["inputText", "outputText", "documentTitle", "suggestions"];

describe("ratingFields", () => {
  it("keeps the metadata and drops every piece of text", () => {
    const f = ratingFields(target);
    expect(f).toMatchObject({ feature: "tone", requestId: "req-1", model: "m", documentId: "doc-1" });
    for (const k of TEXT_FIELDS) expect(f).not.toHaveProperty(k, expect.anything());
  });
});

describe("FeedbackThumbs", () => {
  it("👍 posts the rating without the text", () => {
    render(<FeedbackThumbs target={{ ...target, requestId: "req-a" }} />);
    fireEvent.click(screen.getByLabelText("feedback.up"));
    const body = feedbackBody();
    expect(body.rating).toBe("up");
    expect(body.requestId).toBe("req-a");
    expect(body.documentId).toBe("doc-1");
    for (const k of TEXT_FIELDS) expect(body).not.toHaveProperty(k);
  });

  it("👎 then Cancel posts the bare 👎 without the text", () => {
    render(<FeedbackThumbs target={{ ...target, requestId: "req-b" }} />);
    fireEvent.click(screen.getByLabelText("feedback.down"));
    fireEvent.click(screen.getByText("feedback.cancel"));
    const body = feedbackBody();
    expect(body.rating).toBe("down");
    for (const k of TEXT_FIELDS) expect(body).not.toHaveProperty(k);
  });

  it("👎 then Send with an issue still includes the text", async () => {
    render(<FeedbackThumbs target={{ ...target, requestId: "req-c" }} />);
    fireEvent.click(screen.getByLabelText("feedback.down"));
    fireEvent.click(screen.getByText("feedback.issue.changed_meaning"));
    await act(async () => {
      fireEvent.click(screen.getByText("feedback.send"));
    });
    const body = feedbackBody();
    expect(body.rating).toBe("down");
    expect(body.issues).toEqual(["changed_meaning"]);
    expect(body.inputText).toBe("my private paragraph");
    expect(body.outputText).toBe("the rewritten paragraph");
  });
});
