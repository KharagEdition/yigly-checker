import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import HtmlLang from "./HtmlLang";

afterEach(() => {
  cleanup();
  document.documentElement.lang = "en";
});

describe("HtmlLang: <html lang> on the Japanese, Chinese and Korean pages", () => {
  it("sets the page's language over the layout's lang=\"en\"", () => {
    document.documentElement.lang = "en";
    render(<HtmlLang lang="zh-TW" />);
    expect(document.documentElement.lang).toBe("zh-TW");
  });

  it("keeps it when the interface switch sets its own language after load", async () => {
    render(<HtmlLang lang="ja" />);
    // What LocaleProvider does in its effect, after this component's.
    document.documentElement.lang = "bo";
    await waitFor(() => expect(document.documentElement.lang).toBe("ja"));
  });

  it("gives the interface language back when the visitor leaves the page", async () => {
    const { unmount } = render(<HtmlLang lang="ko" />);
    document.documentElement.lang = "bo";
    await waitFor(() => expect(document.documentElement.lang).toBe("ko"));
    unmount();
    expect(document.documentElement.lang).toBe("bo");
  });
});
