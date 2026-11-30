import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

// The delete panel on /delete-account. The sign-in prompt is the real one; Firebase, the auth
// context and the deletion call are faked. Text is checked by message key.

const h = vi.hoisted(() => {
  class AccountDeletionError extends Error {
    constructor(public readonly key: string) {
      super(key);
    }
  }
  return {
    AccountDeletionError,
    deleteAccount: vi.fn(),
    reauthMethod: vi.fn(),
    auth: {
      user: null as { email: string } | null,
      isAuthenticated: false,
      isLoading: false,
      isSigningIn: false,
      signIn: vi.fn(),
    },
  };
});

vi.mock("@/lib/i18n", () => ({ useT: () => (k: string) => k }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth }));
vi.mock("@/lib/account-deletion", () => ({
  AccountDeletionError: h.AccountDeletionError,
  deleteAccount: h.deleteAccount,
  reauthMethod: h.reauthMethod,
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/email-auth", () => ({
  authErrorKey: () => "auth.err.generic",
  createEmailAccount: vi.fn(),
  MIN_PASSWORD: 8,
  sendResetEmail: vi.fn(),
  signInWithEmail: vi.fn(),
  validEmail: () => true,
}));

import { DeleteAccountPanel } from "./DeleteAccountPanel";

function signedIn(method: "google" | "password" | null, email = "tashi@example.com") {
  h.auth.user = { email };
  h.auth.isAuthenticated = true;
  h.reauthMethod.mockReturnValue(method);
}

const deleteButton = () => screen.getByRole("button", { name: "profile.delete" }) as HTMLButtonElement;
const typeWord = (value: string) => fireEvent.change(screen.getByLabelText("profile.del.confirmLabel"), { target: { value } });
const supportLinks = () => screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("mailto:support@kharagedition.com"));

beforeEach(() => {
  h.auth.user = null;
  h.auth.isAuthenticated = false;
  h.auth.isLoading = false;
  h.auth.signIn.mockReset().mockResolvedValue(undefined);
  h.deleteAccount.mockReset().mockResolvedValue(undefined);
  h.reauthMethod.mockReset().mockReturnValue(null);
});
afterEach(cleanup);

describe("DeleteAccountPanel, signed out", () => {
  it("offers sign-in and the email fallback, and no delete button", async () => {
    render(<DeleteAccountPanel />);

    expect(screen.queryByRole("button", { name: "profile.delete" })).toBeNull();
    expect(supportLinks().length).toBeGreaterThan(0);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "auth.google" })));
    expect(h.auth.signIn).toHaveBeenCalledTimes(1);
  });

  it("shows neither sign-in nor the form while the session is still loading", () => {
    h.auth.isLoading = true;
    render(<DeleteAccountPanel />);

    expect(screen.queryByRole("button", { name: "auth.google" })).toBeNull();
    expect(screen.queryByRole("button", { name: "profile.delete" })).toBeNull();
  });
});

describe("DeleteAccountPanel, signed in", () => {
  it("names the account and keeps Delete disabled until DELETE is typed", () => {
    signedIn("google");
    render(<DeleteAccountPanel />);

    expect(screen.getByText("tashi@example.com")).toBeTruthy();
    expect(deleteButton().disabled).toBe(true);

    typeWord("DELET");
    expect(deleteButton().disabled).toBe(true);
    fireEvent.click(deleteButton());
    expect(h.deleteAccount).not.toHaveBeenCalled();

    typeWord(" delete ");
    expect(deleteButton().disabled).toBe(false);
  });

  it("a Google account is not asked for a password", async () => {
    signedIn("google");
    render(<DeleteAccountPanel />);
    expect(screen.queryByLabelText("auth.password")).toBeNull();

    typeWord("DELETE");
    await act(async () => fireEvent.click(deleteButton()));
    expect(h.deleteAccount).toHaveBeenCalledTimes(1);
    expect(h.deleteAccount).toHaveBeenCalledWith({});
  });

  it("an email account must also type its password, which is sent to the deletion", async () => {
    signedIn("password", "dolma@example.com");
    render(<DeleteAccountPanel />);

    typeWord("DELETE");
    expect(deleteButton().disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("auth.password"), { target: { value: "correct horse" } });
    expect(deleteButton().disabled).toBe(false);

    await act(async () => fireEvent.click(deleteButton()));
    expect(h.deleteAccount).toHaveBeenCalledWith({ password: "correct horse" });
  });

  it("says the account was deleted, and keeps saying so once the session is gone", async () => {
    signedIn("google");
    const { rerender } = render(<DeleteAccountPanel />);
    typeWord("DELETE");
    await act(async () => fireEvent.click(deleteButton()));

    expect(screen.getByRole("status").textContent).toContain("profile.del.done");
    expect(screen.queryByRole("button", { name: "profile.delete" })).toBeNull();

    // Deleting signs the user out; the panel must not fall back to the sign-in prompt.
    h.auth.user = null;
    h.auth.isAuthenticated = false;
    rerender(<DeleteAccountPanel />);
    expect(screen.getByRole("status").textContent).toContain("profile.del.done");
    expect(screen.queryByRole("button", { name: "auth.google" })).toBeNull();
  });

  it("does not flash the sign-in prompt between the sign-out and the result", async () => {
    signedIn("google");
    let finish: () => void = () => {};
    h.deleteAccount.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    const { rerender } = render(<DeleteAccountPanel />);
    typeWord("DELETE");
    fireEvent.click(deleteButton());

    // The device is already signed out, but deleteAccount() has not returned yet.
    h.auth.user = null;
    h.auth.isAuthenticated = false;
    rerender(<DeleteAccountPanel />);
    expect(screen.queryByRole("button", { name: "auth.google" })).toBeNull();

    await act(async () => finish());
    expect(screen.getByRole("status").textContent).toContain("profile.del.done");
  });

  it("shows why a deletion failed and lets the user try again", async () => {
    signedIn("password");
    h.deleteAccount.mockRejectedValueOnce(new h.AccountDeletionError("profile.del.err.password"));
    render(<DeleteAccountPanel />);
    typeWord("DELETE");
    fireEvent.change(screen.getByLabelText("auth.password"), { target: { value: "nope" } });
    await act(async () => fireEvent.click(deleteButton()));

    expect(screen.getByRole("alert").textContent).toContain("profile.del.err.password");
    expect(screen.queryByRole("status")).toBeNull();
    expect(deleteButton().disabled).toBe(false);
  });

  it("reports an unexpected error as a failed deletion", async () => {
    signedIn("google");
    h.deleteAccount.mockRejectedValueOnce(new Error("boom"));
    render(<DeleteAccountPanel />);
    typeWord("DELETE");
    await act(async () => fireEvent.click(deleteButton()));

    expect(screen.getByRole("alert").textContent).toContain("profile.del.err.failed");
  });

  it("deletes once even on a double click", async () => {
    signedIn("google");
    let finish: () => void = () => {};
    h.deleteAccount.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<DeleteAccountPanel />);
    typeWord("DELETE");

    const button = deleteButton(); // its label changes while deleting
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => finish());

    expect(h.deleteAccount).toHaveBeenCalledTimes(1);
  });

  it("an account that cannot sign in again here is sent to email instead of a form", () => {
    signedIn(null);
    render(<DeleteAccountPanel />);

    expect(screen.queryByRole("button", { name: "profile.delete" })).toBeNull();
    expect(supportLinks().length).toBeGreaterThan(0);
  });
});
