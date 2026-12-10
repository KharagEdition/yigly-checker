import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Settings } from "../lib/types";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));
vi.mock("@tauri-apps/plugin-autostart", () => ({
  enable: () => Promise.resolve(),
  disable: () => Promise.resolve(),
  isEnabled: () => Promise.resolve(false),
}));
const setTitle = vi.fn(() => Promise.resolve());
const hide = vi.fn(() => Promise.resolve());
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ setTitle, hide }) }));

const { SettingsWindow, wordsUsedLabel } = await import("./SettingsWindow");

function settings(overrides: Partial<Settings> = {}): Settings {
  return { enabled: true, autoCheck: false, disabledApps: [], seenApps: [], user: null, anonId: "anon", pillDock: null, ...overrides };
}

function answer(s: Settings) {
  invoke.mockImplementation((cmd: string) => {
    if (cmd === "get_settings") return Promise.resolve(s);
    if (cmd === "app_info") return Promise.resolve({ version: "0.1.0", apiBaseUrl: "https://api.example.com", devSignin: false });
    return Promise.resolve(null);
  });
}

beforeEach(() => {
  invoke.mockReset();
  setTitle.mockClear();
  hide.mockClear();
});
afterEach(cleanup);

describe("SettingsWindow → General", () => {
  it("says checking while typing sends the text, and leaves it off until the user turns it on", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    const toggle = screen.getByRole("checkbox", { name: /send the field's text to Yigly 5 s after I stop/i }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(invoke).toHaveBeenCalledWith("set_auto_check", { on: true });
  });

  it("has the selection popup's outside-click switch, off by default", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    const toggle = screen.getByRole("checkbox", { name: /close the selection popup when I click outside/i }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(invoke).toHaveBeenCalledWith("set_close_selection_popup_on_outside_click", { on: true });
    cleanup();
    answer(settings({ closeSelectionPopupOnOutsideClick: true }));
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    expect((screen.getByRole("checkbox", { name: /close the selection popup/i }) as HTMLInputElement).checked).toBe(true);
  });

  it("lists what Yigly never reads", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    const note = screen.getByText(/never reads password fields/i).textContent ?? "";
    expect(note).toMatch(/terminals, password managers, remote\s+desktops/i);
    expect(note).toMatch(/bank and payment pages/i);
  });
});

describe("SettingsWindow → links", () => {
  it("opens help, privacy and terms by name", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByText("Help & feedback"));
    fireEvent.click(screen.getByText("Privacy Policy"));
    fireEvent.click(screen.getByText("Terms of Service"));
    expect(invoke).toHaveBeenCalledWith("open_link", { which: "support" });
    expect(invoke).toHaveBeenCalledWith("open_link", { which: "privacy" });
    expect(invoke).toHaveBeenCalledWith("open_link", { which: "terms" });
  });

  it("links a signed-in user to their account and plan on the website", async () => {
    invoke.mockImplementation((cmd: string) => {
      if (cmd === "get_settings") return Promise.resolve(settings({ user: { uid: "u1", email: "a@example.com", name: "A" } }));
      if (cmd === "get_view") return Promise.resolve({ signedIn: true });
      if (cmd === "quota") return Promise.reject(new Error("offline"));
      if (cmd === "account") return Promise.resolve({ plan: "starter", tier: "free", unlimited: false });
      return Promise.resolve(null);
    });
    render(<SettingsWindow />);
    expect(await screen.findByText("Plan: Starter")).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith("account");
    fireEvent.click(await screen.findByText("Your account and plan on the website"));
    expect(invoke).toHaveBeenCalledWith("open_link", { which: "account" });
  });

  it("translates the plan name in Tibetan", async () => {
    const { LocaleProvider } = await import("../lib/i18n");
    invoke.mockImplementation((cmd: string) => {
      if (cmd === "get_settings") return Promise.resolve(settings({ uiLanguage: "bo", user: { uid: "u1", email: "a@example.com", name: "A" } }));
      if (cmd === "get_view") return Promise.resolve({ signedIn: true });
      if (cmd === "quota") return Promise.reject(new Error("offline"));
      if (cmd === "account") return Promise.resolve({ plan: "premium", tier: "premium", unlimited: false });
      return Promise.resolve(null);
    });
    render(
      <LocaleProvider locale="bo">
        <SettingsWindow />
      </LocaleProvider>,
    );
    expect(await screen.findByText("འཆར་གཞི། མཐོ་རིམ།")).toBeTruthy();
    expect(screen.queryByText(/Premium/)).toBeNull();
  });

  it("says that signing out signs out every device", async () => {
    // DSK-A-14: the backend's logout revokes every refresh token of the account.
    invoke.mockImplementation((cmd: string) => {
      if (cmd === "get_settings") return Promise.resolve(settings({ user: { uid: "u1", email: "a@example.com", name: "A" } }));
      if (cmd === "get_view") return Promise.resolve({ signedIn: true });
      return Promise.resolve(null);
    });
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByText("Sign out on all devices"));
    expect(screen.getByText(/also signs you out of Yigly on your phone/)).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith("sign_out");
  });
});

describe("SettingsWindow → Help improve Yigly (research consent)", () => {
  function signedIn(consent: { research: boolean; locked: boolean } | null, save?: (on: boolean) => Promise<unknown>) {
    invoke.mockImplementation((cmd: string, args?: { on?: boolean }) => {
      if (cmd === "get_settings") return Promise.resolve(settings({ user: { uid: "u1", email: "a@example.com", name: "A" } }));
      if (cmd === "get_view") return Promise.resolve({ signedIn: true });
      if (cmd === "get_research_consent") return Promise.resolve(consent);
      if (cmd === "set_research_consent") return save ? save(args!.on!) : Promise.resolve({ research: args!.on, locked: false });
      return Promise.resolve(null);
    });
  }

  it("shows the account's choice with the plain wording, and saves a change", async () => {
    signedIn({ research: true, locked: false });
    render(<SettingsWindow />);
    const toggle = (await screen.findByRole("checkbox", { name: /Help improve Yigly/ })) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(false);
    expect(screen.getByText(/We never sell your data or share it with third parties\./)).toBeTruthy();
    fireEvent.click(toggle);
    expect(invoke).toHaveBeenCalledWith("set_research_consent", { on: false });
    await waitFor(() => expect(toggle.checked).toBe(false));
  });

  it("is off and cannot be turned on for under-18s", async () => {
    signedIn({ research: false, locked: true });
    render(<SettingsWindow />);
    const toggle = (await screen.findByRole("checkbox", { name: /Help improve Yigly/ })) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(true);
    expect(screen.getByText("Always off for under-18s.")).toBeTruthy();
  });

  it("puts the switch back when saving fails", async () => {
    signedIn({ research: false, locked: false }, () => Promise.reject("Can't reach Yigly. Check your connection."));
    render(<SettingsWindow />);
    const toggle = (await screen.findByRole("checkbox", { name: /Help improve Yigly/ })) as HTMLInputElement;
    fireEvent.click(toggle);
    expect(await screen.findByText(/Can't reach Yigly/)).toBeTruthy();
    expect(toggle.checked).toBe(false);
  });

  it("is not shown when signed out", async () => {
    answer(settings());
    render(<SettingsWindow />);
    await screen.findByText("Sign in with your browser");
    expect(screen.queryByText("Help improve Yigly")).toBeNull();
    expect(invoke).not.toHaveBeenCalledWith("get_research_consent");
  });
});

describe("SettingsWindow → words", () => {
  it("says today for a daily allowance", () => {
    expect(wordsUsedLabel("day")).toBe("Words used today");
    expect(wordsUsedLabel("month")).toBe("Words used this month");
  });
});

describe("SettingsWindow → new plans' meter", () => {
  function signedInWithQuota(quota: Record<string, unknown>, uiLanguage?: "bo") {
    invoke.mockImplementation((cmd: string) => {
      if (cmd === "get_settings") return Promise.resolve(settings({ uiLanguage, user: { uid: "u1", email: "a@example.com", name: "A" } }));
      if (cmd === "get_view") return Promise.resolve({ signedIn: true });
      if (cmd === "quota") return Promise.resolve(quota);
      if (cmd === "account") return Promise.resolve({ plan: "starter", tier: "free", unlimited: false });
      return Promise.resolve(null);
    });
  }
  const allowance = { plan: "starter", shared: true, usedPercent: 25, left: { englishWords: 3800, tibetanSyllables: 600, a4Pages: { english: 7, tibetan: 2 } }, counters: [] };

  it("shows one bar and what is left when the server sends the allowance", async () => {
    signedInWithQuota({ words: { used: 100, limit: 2000, period: "day" }, allowance });
    const { container } = render(<SettingsWindow />);
    expect(await screen.findByText("≈ 3,800 English words or 600 Tibetan syllables left")).toBeTruthy();
    const bars = container.querySelectorAll(".allowance-bar > i");
    expect(bars).toHaveLength(1);
    expect((bars[0] as HTMLElement).style.width).toBe("25%");
    expect(screen.queryByText(/Words used today/)).toBeNull();
  });

  it("says it in Tibetan with Tibetan digits", async () => {
    const { LocaleProvider } = await import("../lib/i18n");
    signedInWithQuota({ allowance: { ...allowance, shared: false } }, "bo");
    render(
      <LocaleProvider locale="bo">
        <SettingsWindow />
      </LocaleProvider>,
    );
    expect(await screen.findByText("དབྱིན་ཡིག་ཚིག་ ༣༨༠༠ ཙམ་དང་བོད་ཡིག་ཚེག་བར་ ༦༠༠ ཙམ་ལྷག་ཡོད།")).toBeTruthy();
  });

  it("keeps today's words-used line, and no bar, when the allowance is absent or malformed", async () => {
    for (const quota of [{ words: { used: 100, limit: 2000, period: "day" } }, { words: { used: 100, limit: 2000, period: "day" }, allowance: { usedPercent: 5 } }]) {
      signedInWithQuota(quota);
      const { container } = render(<SettingsWindow />);
      expect(await screen.findByText(/Words used today/)).toBeTruthy();
      expect(screen.getByText(/100 of 2,000/)).toBeTruthy();
      expect(container.querySelector(".allowance-bar")).toBeNull();
      expect(screen.queryByText(/Tibetan syllables left/)).toBeNull();
      cleanup();
    }
  });
});

describe("SettingsWindow → Your dictionary", () => {
  let words: string[];
  let max: number;
  beforeEach(() => {
    words = ["Samye", "momo", "བསམ་ཡས"];
    max = 5000;
    invoke.mockImplementation((cmd: string, args?: { word?: string }) => {
      if (cmd === "get_settings") return Promise.resolve(settings());
      if (cmd === "dictionary_list") return Promise.resolve({ words, max, pending: 0 });
      if (cmd === "dictionary_add") {
        if (args?.word?.includes(" ")) return Promise.reject("has_space");
        if (words.length >= max) return Promise.reject(`list_full:${max}`);
        return Promise.resolve(args?.word);
      }
      if (cmd === "dictionary_remove") return Promise.resolve(true);
      return Promise.resolve(null);
    });
  });

  it("lists the words with the count, and searches them", async () => {
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "Dictionary" }));
    expect(await screen.findByText("3 / 5,000")).toBeTruthy();
    expect(screen.getByText("Samye")).toBeTruthy();
    expect(screen.getByText("བསམ་ཡས").className).toBe("bo");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search your dictionary" }), { target: { value: "MO" } });
    expect(screen.queryByText("Samye")).toBeNull();
    expect(screen.getByText("momo")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search your dictionary" }), { target: { value: "zz" } });
    expect(screen.getByText(/No word matches/)).toBeTruthy();
  });

  it("adds a typed word, and says why one is refused", async () => {
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "Dictionary" }));
    const input = (await screen.findByRole("textbox", { name: "Word to add" })) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Dalai Lama" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Add one word at a time, without spaces.");
    expect(input.value).toBe("Dalai Lama");
    fireEvent.change(input, { target: { value: "Tenzin" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dictionary_add", { word: "Tenzin" }));
    await waitFor(() => expect(input.value).toBe(""));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("removes a word with ×", async () => {
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "Dictionary" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove momo" }));
    expect(invoke).toHaveBeenCalledWith("dictionary_remove", { word: "momo" });
  });

  it("says where the words are kept when signed out, and when the list is empty", async () => {
    words = [];
    max = 100;
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "Dictionary" }));
    expect(await screen.findByText(/No words yet/)).toBeTruthy();
    expect(screen.getByText(/they stay on this computer/)).toBeTruthy();
    expect(screen.getByText("0 / 100")).toBeTruthy();
  });

  it("counts against the account's limit, over it after a downgrade, and says it when full", async () => {
    words = Array.from({ length: 120 }, (_, i) => `w${i}x`);
    max = 100;
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "Dictionary" }));
    expect(await screen.findByText("120 / 100")).toBeTruthy();
    const input = (await screen.findByRole("textbox", { name: "Word to add" })) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Tenzin" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Your dictionary is full (100 words on your plan). Remove a word to add another.");
  });
});

describe("SettingsWindow → App language", () => {
  it("offers Automatic, English and Tibetan, and saves the choice", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    const select = screen.getByLabelText("App language") as HTMLSelectElement;
    expect(select.value).toBe("auto");
    expect([...select.options].map((o) => o.textContent)).toEqual(["Automatic", "English", "བོད་ཡིག"]);
    fireEvent.change(select, { target: { value: "bo" } });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_ui_language", { value: "bo" }));
  });

  it("shows every tab in Tibetan when Tibetan is chosen", async () => {
    const { LocaleProvider } = await import("../lib/i18n");
    answer(settings({ uiLanguage: "bo" }));
    render(
      <LocaleProvider locale="bo">
        <SettingsWindow />
      </LocaleProvider>,
    );
    for (const name of ["ཐོ་ཁོངས།", "མཉེན་ཆས།", "ཚིག་མཛོད།", "སྤྱིར་བཏང་།"]) expect(await screen.findByRole("tab", { name })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "སྤྱིར་བཏང་།" }));
    expect((screen.getByLabelText("མཐུད་ངོས་སྐད་ཡིག") as HTMLSelectElement).value).toBe("bo");
    // No English sentence is left in the window (the brand, the language names and the version aside).
    const text = document.body.textContent ?? "";
    const english = text.match(/[A-Za-z]{4,}(?: [A-Za-z]{2,})+/g) ?? [];
    expect(english.filter((s) => !/^(Yigly Desktop)$/.test(s))).toEqual([]);
  });

  it("links to the right pages", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByText("Help & feedback"));
    fireEvent.click(screen.getByText("Privacy Policy"));
    fireEvent.click(screen.getByText("Terms of Service"));
    await waitFor(() => {
      for (const which of ["support", "privacy", "terms"]) expect(invoke).toHaveBeenCalledWith("open_link", { which });
    });
  });
});

describe("SettingsWindow → version line", () => {
  it("shows the version and the build's date, not today's", async () => {
    expect(__BUILD_DATE__).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const { buildDateLabel } = await import("../lib/i18n");
    answer(settings());
    render(<SettingsWindow />);
    const line = await screen.findByText(/^Yigly Desktop 0\.1\.0 · Updated /);
    expect(line.textContent).toBe(`Yigly Desktop 0.1.0 · Updated ${buildDateLabel("en", __BUILD_DATE__)} · https://api.example.com`);
  });

  it("says it in Tibetan, with Tibetan digits", async () => {
    const { LocaleProvider, buildDateLabel } = await import("../lib/i18n");
    answer(settings({ uiLanguage: "bo" }));
    render(
      <LocaleProvider locale="bo">
        <SettingsWindow />
      </LocaleProvider>,
    );
    const line = await screen.findByText(/^Yigly Desktop 0\.1\.0 · /);
    expect(line.textContent).toContain(`${buildDateLabel("bo", __BUILD_DATE__)} གསར་སྒྱུར།`);
    expect(line.textContent).not.toMatch(/Updated/);
  });
});

describe("SettingsWindow → macOS frame", () => {
  const APPS = [
    { id: "com.tinyspeck.slackmacgap", title: "Slack" },
    { id: "com.apple.Notes", title: "" },
  ];

  async function renderOn(os: "macos" | "windows", locale: "en" | "bo" = "en", s: Settings = settings()) {
    const { LocaleProvider } = await import("../lib/i18n");
    answer(s);
    return render(
      <LocaleProvider locale={locale} os={os}>
        <SettingsWindow />
      </LocaleProvider>,
    );
  }

  it("shows the same four tabs as a toolbar with icons, titled with the open tab", async () => {
    const { container } = await renderOn("macos");
    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((b) => b.textContent)).toEqual(["Account", "Apps", "Dictionary", "General"]);
    for (const b of tabs) expect(b.querySelector("svg")).toBeTruthy();
    expect(container.querySelector(".mac-toolbar .mac-tabs")).toBeTruthy();
    expect(container.querySelector("nav.tabs")).toBeNull();
    // No "Yigly" heading: the window's title is the tab's name.
    expect(container.querySelector(".settings-head h1")).toBeNull();
    expect(container.querySelector(".mac-toolbar-title")?.textContent).toBe("Account");
    await waitFor(() => expect(setTitle).toHaveBeenLastCalledWith("Account"));
    fireEvent.click(screen.getByRole("tab", { name: "General" }));
    expect(container.querySelector(".mac-toolbar-title")?.textContent).toBe("General");
    await waitFor(() => expect(setTitle).toHaveBeenLastCalledWith("General"));
    // The same General content, in macOS words.
    expect(screen.getByRole("checkbox", { name: "Open Yigly at login" })).toBeTruthy();
    expect(screen.getByText(/menu bar\. Automatic uses .* the macOS language/)).toBeTruthy();
  });

  it("lets the toolbar drag the window, but not its buttons", async () => {
    const { container } = await renderOn("macos");
    await screen.findAllByRole("tab");
    expect(container.querySelector(".mac-toolbar")?.hasAttribute("data-tauri-drag-region")).toBe(true);
    expect(container.querySelector(".mac-toolbar-title")?.hasAttribute("data-tauri-drag-region")).toBe(true);
    for (const b of screen.getAllByRole("tab")) expect(b.hasAttribute("data-tauri-drag-region")).toBe(false);
  });

  it("closes (hides) with ⌘W, and not with other keys", async () => {
    await renderOn("macos");
    await screen.findAllByRole("tab");
    fireEvent.keyDown(window, { key: "w", ctrlKey: true });
    fireEvent.keyDown(window, { key: "w", metaKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: "q", metaKey: true });
    expect(hide).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "w", metaKey: true });
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it("names each app first, with its bundle id small under it", async () => {
    await renderOn("macos", "en", settings({ seenApps: APPS }));
    fireEvent.click(await screen.findByRole("tab", { name: "Apps" }));
    const slack = screen.getByRole("checkbox", { name: /Slack/ }).closest("label")!;
    expect(slack.querySelector("b")?.textContent).toBe("Slack");
    expect(slack.querySelector("small")?.textContent).toBe("com.tinyspeck.slackmacgap");
    // No name known: the bundle id is the name.
    const notes = screen.getByRole("checkbox", { name: /com\.apple\.Notes/ }).closest("label")!;
    expect(notes.querySelector("b")?.textContent).toBe("com.apple.Notes");
  });

  it("shows the toolbar in Tibetan, with no English left", async () => {
    await renderOn("macos", "bo", settings({ uiLanguage: "bo" }));
    for (const name of ["ཐོ་ཁོངས།", "མཉེན་ཆས།", "ཚིག་མཛོད།", "སྤྱིར་བཏང་།"]) expect(await screen.findByRole("tab", { name })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "སྤྱིར་བཏང་།" }));
    await waitFor(() => expect(setTitle).toHaveBeenLastCalledWith("སྤྱིར་བཏང་།"));
    const text = document.body.textContent ?? "";
    const english = text.match(/[A-Za-z]{4,}(?: [A-Za-z]{2,})+/g) ?? [];
    expect(english.filter((s) => !/^(Yigly Desktop)$/.test(s))).toEqual([]);
  });

  it("keeps the Windows frame and words exactly as before", async () => {
    const { container } = await renderOn("windows", "en", settings({ seenApps: APPS }));
    await screen.findAllByRole("tab");
    expect(container.querySelector(".settings-head h1")?.textContent).toBe("Yigly");
    expect(container.querySelector("nav.tabs")).toBeTruthy();
    expect(container.querySelector(".mac-toolbar")).toBeNull();
    for (const b of screen.getAllByRole("tab")) expect(b.querySelector("svg")).toBeNull();
    expect(setTitle).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "w", metaKey: true });
    expect(hide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: "Apps" }));
    const slack = screen.getByRole("checkbox", { name: /Slack/ }).closest("label")!;
    expect(slack.querySelector("b")?.textContent).toBe("com.tinyspeck.slackmacgap");
    expect(slack.querySelector("small")?.textContent).toBe("Slack");
    expect(slack.querySelector(".app-letter")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "General" }));
    expect(screen.getByRole("checkbox", { name: "Start Yigly when I sign in to the computer" })).toBeTruthy();
    expect(screen.getByText(/the tray\. Automatic uses .* the Windows language/)).toBeTruthy();
  });
});

