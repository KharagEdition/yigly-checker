import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DesktopHandoff } from "./DesktopHandoff";
import { loopbackTarget } from "@/lib/desktop-signin";

const target = loopbackTarget("50000", "0123456789abcdef0123456789abcdef")!;

afterEach(cleanup);

function setup(getToken = vi.fn(async () => "ey.token")) {
  const submit = vi.fn();
  const useAnother = vi.fn();
  render(<DesktopHandoff target={target} account="tashi@example.com" getToken={getToken} onUseAnotherAccount={useAnother} submit={submit} />);
  return { getToken, submit, useAnother };
}

describe("DesktopHandoff", () => {
  it("shows the account and sends nothing until the click", async () => {
    const { getToken, submit } = setup();
    expect(screen.getByText("tashi@example.com")).toBeTruthy();
    await act(async () => {});
    expect(getToken).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in to Yigly Desktop" })));
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(target, "ey.token");
  });

  it("'Use a different account' sends nothing", async () => {
    const { getToken, submit, useAnother } = setup();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use a different account" })));
    expect(useAnother).toHaveBeenCalledTimes(1);
    expect(getToken).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends once even on a double click", async () => {
    let resolve: (t: string) => void = () => {};
    const getToken = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const { submit } = setup(getToken);
    const button = screen.getByRole("button", { name: "Sign in to Yigly Desktop" });
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => resolve("ey.token"));
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("shows an error when the token can't be fetched", async () => {
    const { submit } = setup(vi.fn(async () => Promise.reject(new Error("offline"))));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in to Yigly Desktop" })));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
