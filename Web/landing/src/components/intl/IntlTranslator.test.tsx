import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LocaleProvider } from "@/lib/i18n";
import { INTL_CONTENT, INTL_LOCALES, TIBETAN_TRANSLATE_SAMPLE } from "@/data/intl-pages";
import IntlTranslator, { translatorWidget, type IntlTranslatorProps } from "./IntlTranslator";

const { translate } = vi.hoisted(() => ({
  translate: vi.fn(async (...args: [text: string, source: string, target: string]) => ({ original: args[0], translated: "x", requestId: "r" })),
}));
vi.mock("@/lib/firebase", () => ({ auth: {}, getFirebaseAuth: () => ({}), getGoogleProvider: vi.fn() }));
vi.mock("@/components/feedback/FeedbackThumbs", () => ({ FeedbackThumbs: () => null }));
vi.mock("@/lib/analytics", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics")>()), track: vi.fn() }));
vi.mock("@/lib/free-try", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/free-try")>();
  return { ...real, freeTry: { ...real.freeTry, translate: (...a: [string, string, string]) => translate(...a) } };
});

afterEach(() => {
  cleanup();
  translate.mockClear();
  localStorage.clear();
});

function props(locale: (typeof INTL_LOCALES)[number]): IntlTranslatorProps {
  const { ui, apiLanguage } = INTL_CONTENT[locale];
  return {
    apiLanguage,
    labels: { toTibetan: ui.toTibetan, fromTibetan: ui.fromTibetan, swap: ui.swap },
    placeholders: { toTibetan: ui.placeholderToTibetan, fromTibetan: ui.placeholderFromTibetan },
    samples: { toTibetan: ui.sample, fromTibetan: TIBETAN_TRANSLATE_SAMPLE },
    slug: `${locale}/tibetan-translator`,
  };
}

describe("intl translator", () => {
  it.each(INTL_LOCALES)("%s: both directions use the page's language and Tibetan", (locale) => {
    const p = props(locale);
    expect(translatorWidget(p, true)).toMatchObject({ source: p.apiLanguage, target: "bo", sample: p.samples.toTibetan });
    expect(translatorWidget(p, false)).toMatchObject({ source: "bo", target: p.apiLanguage, sample: TIBETAN_TRANSLATE_SAMPLE });
  });

  it("sends <language> → Tibetan, then Tibetan → <language> after the swap", async () => {
    const p = props("ja");
    render(
      <LocaleProvider>
        <IntlTranslator {...p} />
      </LocaleProvider>,
    );
    const input = () => screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(input().placeholder).toBe(p.placeholders.toTibetan);

    fireEvent.change(input(), { target: { value: "こんにちは" } });
    fireEvent.click(screen.getByRole("button", { name: "Translate" }));
    await waitFor(() => expect(translate).toHaveBeenCalledWith("こんにちは", "japanese", "bo"));

    // The button's spoken name says what it does and contains the text shown on it.
    fireEvent.click(screen.getByRole("button", { name: `${p.labels.swap}: ${p.labels.fromTibetan}` }));
    expect(input().value).toBe("");
    expect(input().placeholder).toBe(p.placeholders.fromTibetan);
    fireEvent.change(input(), { target: { value: "བཀྲ་ཤིས་བདེ་ལེགས།" } });
    fireEvent.click(screen.getByRole("button", { name: "Translate" }));
    await waitFor(() => expect(translate).toHaveBeenLastCalledWith("བཀྲ་ཤིས་བདེ་ལེགས།", "bo", "japanese"));
  });
});
