// Tibetan mode writes Tibetan digits (docs/design/TIBETAN-TYPOGRAPHY.md §6); English is unchanged.
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { LocaleProvider, useT } from "./i18n";
import { localDigits, localNumber } from "./numbers";
import { wordsLeftText } from "./plan-display";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("localNumber / localDigits", () => {
  it("writes Tibetan digits without thousands commas, as the desktop app does", () => {
    expect(localNumber("bo", 0)).toBe("༠");
    expect(localNumber("bo", 1234567890)).toBe("༡༢༣༤༥༦༧༨༩༠");
    expect(localNumber("bo", 2.5)).toBe("༢.༥");
  });

  it("leaves English as it was", () => {
    expect(localNumber("en", 200000)).toBe("200,000");
    expect(localDigits("en", "$2.50")).toBe("$2.50");
  });

  it("changes only the digits of a string the interface built", () => {
    expect(localDigits("bo", "$2.50 · 14:05 · 10.0 MB")).toBe("$༢.༥༠ · ༡༤:༠༥ · ༡༠.༠ MB");
  });

  it("writes the words left in Tibetan digits", () => {
    const t = (_k: string, vars?: Record<string, string | number>) => String(vars?.n ?? "");
    const usage = { limit: 5000, used: 3300, remaining: 1700, period: "day" } as Parameters<typeof wordsLeftText>[0];
    expect(wordsLeftText(usage, t, "bo")).toBe("༡༧༠༠");
    expect(wordsLeftText(usage, t, "en")).toBe("1,700");
  });
});

describe("t() placeholders", () => {
  function Line() {
    const t = useT();
    // A number is a count; a string (an email address, a version) is never touched.
    return (
      <p>
        {t("auth.wordsLeftDay", { n: 1500 })}|{t("auth.resetSent", { email: "a1@b2.example" })}
      </p>
    );
  }

  it("converts numbers in Tibetan and keeps strings as given", async () => {
    localStorage.setItem("yigly.locale", "bo");
    const { container, findByText } = render(
      <LocaleProvider>
        <Line />
      </LocaleProvider>,
    );
    await findByText(/༡༥༠༠/);
    expect(container.textContent).toContain("a1@b2.example");
    expect(container.textContent).not.toContain("1500");
  });

  it("keeps Western digits in English", () => {
    const { container } = render(<Line />);
    expect(container.textContent).toContain("1500");
    expect(container.textContent).not.toMatch(/[༠-༩]/);
  });
});
