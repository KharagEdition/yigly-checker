import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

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
vi.mock("@/lib/profile-store", () => ({
  useProfile: () => ({ profile: {}, status: {}, prefs: {}, save: vi.fn(), savePrefs: vi.fn() }),
}));
vi.mock("@/lib/analytics", () => ({ markPaywallTrigger: vi.fn() }));
vi.mock("@/components/feedback/FeedbackThumbs", () => ({ ReportProblem: () => null }));
vi.mock("@/components/LanguageToggle", () => ({ LanguageToggle: () => null }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));

import { ProfilePage } from "./ProfilePage";

afterEach(cleanup);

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
