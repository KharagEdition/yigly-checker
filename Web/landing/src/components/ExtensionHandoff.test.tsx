import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExtensionHandoff } from "./ExtensionHandoff";
import { DEV_EXTENSION_ID, SIGNIN, type RuntimeLike } from "@/lib/extension-signin";

const STATE = "0123456789abcdef0123456789abcdef";

afterEach(cleanup);

function runtime(reply: (m: { type: string }) => unknown) {
  const sent: unknown[] = [];
  const rt: RuntimeLike = {
    sendMessage(id, message, callback) {
      sent.push(message);
      if (id !== DEV_EXTENSION_ID) {
        rt.lastError = { message: "no" };
        callback(undefined);
        rt.lastError = undefined;
        return;
      }
      callback(reply(message as { type: string }));
    },
  };
  return { rt, sent };
}

async function setup(reply: (m: { type: string }) => unknown, requireTrustedClick = false) {
  const { rt, sent } = runtime(reply);
  const getToken = vi.fn(async () => "ey.token");
  const useAnother = vi.fn();
  render(
    <ExtensionHandoff
      state={STATE}
      account="tashi@example.com"
      getToken={getToken}
      onUseAnotherAccount={useAnother}
      runtime={rt}
      requireTrustedClick={requireTrustedClick}
    />,
  );
  await act(async () => {});
  return { sent, getToken, useAnother };
}

const tokenMessages = (sent: unknown[]) => sent.filter((m) => (m as { type: string }).type === SIGNIN);

describe("ExtensionHandoff", () => {
  it("shows the account and sends no token until the click", async () => {
    const { sent, getToken } = await setup(() => ({ ok: true }));
    expect(screen.getByText("tashi@example.com")).toBeTruthy();
    expect(getToken).not.toHaveBeenCalled();
    expect(tokenMessages(sent)).toEqual([]);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in to the Yigly extension" })));
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(tokenMessages(sent)).toEqual([{ type: SIGNIN, state: STATE, firebaseToken: "ey.token" }]);
    expect(screen.getByRole("status").textContent).toContain("You can close this tab");
  });

  it("ignores a click a script made (not trusted)", async () => {
    const { sent, getToken } = await setup(() => ({ ok: true }), true);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in to the Yigly extension" })));
    expect(getToken).not.toHaveBeenCalled();
    expect(tokenMessages(sent)).toEqual([]);
  });

  it("says so when no extension is waiting, and offers no button", async () => {
    await setup(() => ({ ok: false }));
    expect(screen.queryByRole("button", { name: "Sign in to the Yigly extension" })).toBeNull();
    expect(screen.getByText(/not waiting for a sign-in/)).toBeTruthy();
  });

  it("shows the extension's refusal", async () => {
    await setup((m) => ({ ok: m.type !== SIGNIN }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in to the Yigly extension" })));
    expect(screen.getByRole("alert").textContent).toContain("refused");
  });

  it("'Use a different account' sends nothing", async () => {
    const { sent, getToken, useAnother } = await setup(() => ({ ok: true }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use a different account" })));
    expect(useAnother).toHaveBeenCalledTimes(1);
    expect(getToken).not.toHaveBeenCalled();
    expect(tokenMessages(sent)).toEqual([]);
  });
});
