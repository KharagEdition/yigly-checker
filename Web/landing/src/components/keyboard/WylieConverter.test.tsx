import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// The /wylie-to-tibetan converter converts as you type and never makes a request.
vi.mock("@/lib/i18n", async () => {
  const { editorMessages } = await import("@/lib/i18n/messages/editor");
  const { toolMessages } = await import("@/lib/i18n/messages/tools");
  const all = { ...editorMessages.en, ...toolMessages.en } as Record<string, string>;
  const t = (k: string, vars: Record<string, string | number> = {}) => (all[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => String(vars[v]));
  return { useT: () => t, useLocale: () => ({ t, locale: "en" }) };
});

import WylieConverter from "./WylieConverter";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("WylieConverter", () => {
  it("shows Tibetan as you type, without any request", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<WylieConverter />);
    fireEvent.change(screen.getByLabelText("Wylie (EWTS)"), { target: { value: "bkra shis bde legs/" } });
    expect((screen.getByLabelText("Tibetan script") as HTMLTextAreaElement).value).toBe("བཀྲ་ཤིས་བདེ་ལེགས།");
    expect(screen.getByText(/Nothing you type is sent anywhere/)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("lists doubtful syllables", () => {
    render(<WylieConverter />);
    fireEvent.change(screen.getByLabelText("Wylie (EWTS)"), { target: { value: "rbya" } });
    expect(screen.getByText(/^Check these \(\d+\)$/)).toBeTruthy();
    expect(screen.getByText(/Superscript "r" does not occur above/)).toBeTruthy();
  });

  it("inserts an example", () => {
    render(<WylieConverter />);
    fireEvent.click(screen.getByText("Insert example"));
    expect((screen.getByLabelText("Tibetan script") as HTMLTextAreaElement).value).toBe("བཀྲ་ཤིས་བདེ་ལེགས། ཐུགས་རྗེ་ཆེ།");
  });
});
