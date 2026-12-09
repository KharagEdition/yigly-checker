import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// Profile → Privacy: "Delete account" goes to /delete-account, where the account is really deleted.
// It used to open an email to support, like "Download my data" still does.

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { uid: "u1", email: "tashi@example.com", name: "Tashi", picture: "" },
    plan: "free",
    wordUsage: null,
    refreshQuota: async () => {},
    signOut: async () => {},
  }),
}));
vi.mock("@/lib/api-client", () => ({ apiClient: { getMe: () => new Promise(() => {}), getDictionary: () => new Promise(() => {}) } }));
const store = vi.hoisted(() => ({ profile: {} as Record<string, unknown>, save: (() => {}) as (...a: unknown[]) => unknown }));
vi.mock("@/lib/profile-store", () => ({
  useProfile: () => ({ profile: store.profile, status: {}, prefs: {}, save: store.save, savePrefs: () => {} }),
}));
vi.mock("@/lib/analytics", () => ({ markPaywallTrigger: vi.fn() }));
vi.mock("@/components/feedback/FeedbackThumbs", () => ({ ReportProblem: () => null }));
vi.mock("@/components/LanguageToggle", () => ({ LanguageToggle: () => null }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));

import { ProfilePage } from "./ProfilePage";

afterEach(() => {
  cleanup();
  store.profile = {};
});

const hrefs = (container: HTMLElement) => Array.from(container.querySelectorAll("#privacy a")).map((a) => a.getAttribute("href") ?? "");

describe("ProfilePage, privacy section", () => {
  it("sends Delete account to /delete-account instead of an email", () => {
    const { container } = render(<ProfilePage />);
    const links = hrefs(container);

    expect(links).toContain("/delete-account");
    expect(links.some((h) => h.startsWith("mailto:") && h.includes("deletion"))).toBe(false);
  });

  it("still sends Download my data by email", () => {
    const { container } = render(<ProfilePage />);
    expect(hrefs(container).some((h) => h.startsWith("mailto:support@kharagedition.com") && h.includes("Data%20export%20request"))).toBe(true);
  });
});

describe("ProfilePage, research consent switch", () => {
  const consent = { analytics: true, marketing: false, research: true };
  const researchSwitch = () => screen.getByRole("switch", { name: "Help improve Yigly" });

  it("shows the new wording and the saved choice, and saves a change", () => {
    const save = vi.fn();
    store.profile = { ageGroup: "25_34", consent };
    store.save = save;
    render(<ProfilePage />);
    expect(screen.getByText(/Allow your writing to be used to train and improve Yigly/)).toBeTruthy();
    expect(researchSwitch().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(researchSwitch());
    expect(save).toHaveBeenCalledWith({ consent: { research: false } }, "privacy");
  });

  it("is off and locked for under-18s, even if research was stored on", () => {
    const save = vi.fn();
    store.profile = { ageGroup: "under_18", consent };
    store.save = save;
    render(<ProfilePage />);
    expect(researchSwitch().getAttribute("aria-checked")).toBe("false");
    expect((researchSwitch() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Always off for under-18s.")).toBeTruthy();
    fireEvent.click(researchSwitch());
    expect(save).not.toHaveBeenCalled();
  });

  it("shows research off when there is no profile yet (age unknown)", () => {
    store.profile = {};
    render(<ProfilePage />);
    expect(researchSwitch().getAttribute("aria-checked")).toBe("false");
  });
});
