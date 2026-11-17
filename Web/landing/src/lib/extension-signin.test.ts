import { describe, expect, it, vi } from "vitest";
import {
  DEV_EXTENSION_ID,
  HELLO,
  SIGNIN,
  allowedExtensionIds,
  findWaitingExtension,
  sendToExtension,
  signinState,
  type RuntimeLike,
} from "./extension-signin";

const STATE = "0123456789abcdef0123456789abcdef";
const OTHER = "abcdefghijklmnopabcdefghijklmnop";

/** A fake chrome.runtime where `installed` maps an extension ID to its message handler. */
function fakeRuntime(installed: Record<string, (msg: unknown) => unknown>): RuntimeLike & { sent: [string, unknown][] } {
  const rt: RuntimeLike & { sent: [string, unknown][] } = {
    sent: [],
    lastError: undefined,
    sendMessage(id, message, callback) {
      rt.sent.push([id, message]);
      const handler = installed[id];
      if (!handler) {
        rt.lastError = { message: "Could not establish connection." };
        callback(undefined);
        rt.lastError = undefined;
        return;
      }
      callback(handler(message));
    },
  };
  return rt;
}

describe("signinState", () => {
  it("accepts the extension's state", () => {
    expect(signinState(STATE)).toBe(STATE);
  });
  it("refuses a missing, short, long or odd state", () => {
    for (const bad of [null, "", "short", "a".repeat(129), `${STATE}&firebaseToken=x`, `${STATE} `, "é".repeat(40)]) {
      expect(signinState(bad)).toBeNull();
    }
  });
});

describe("allowed extension IDs", () => {
  it("is a fixed list of well-formed IDs", () => {
    for (const id of allowedExtensionIds()) expect(id).toMatch(/^[a-p]{32}$/);
  });

  it("accepts the dev build only until store IDs exist", () => {
    expect(allowedExtensionIds([])).toEqual([DEV_EXTENSION_ID]);
    const store = ["abcdefghijklmnopabcdefghijklmnop"];
    expect(allowedExtensionIds(store)).toEqual(store);
    expect(allowedExtensionIds(store)).not.toContain(DEV_EXTENSION_ID);
  });
});

describe("findWaitingExtension", () => {
  it("returns null without an extension runtime", async () => {
    expect(await findWaitingExtension(null, STATE)).toBeNull();
  });

  it("finds the allowed extension that answers the hello for this state", async () => {
    const rt = fakeRuntime({
      [DEV_EXTENSION_ID]: (m) => ({ ok: (m as { state: string }).state === STATE }),
    });
    expect(await findWaitingExtension(rt, STATE)).toBe(DEV_EXTENSION_ID);
    expect(rt.sent).toEqual([[DEV_EXTENSION_ID, { type: HELLO, state: STATE }]]);
    expect(await findWaitingExtension(rt, OTHER)).toBeNull();
  });

  it("never contacts an ID outside the allowed list", async () => {
    const rt = fakeRuntime({ [OTHER]: () => ({ ok: true }) });
    expect(await findWaitingExtension(rt, STATE)).toBeNull();
    expect(rt.sent.map(([id]) => id)).not.toContain(OTHER);
  });

  it("gives up on an extension that never answers", async () => {
    vi.useFakeTimers();
    const rt: RuntimeLike = { sendMessage: () => {} };
    const found = findWaitingExtension(rt, STATE, [DEV_EXTENSION_ID], 100);
    await vi.advanceTimersByTimeAsync(150);
    expect(await found).toBeNull();
    vi.useRealTimers();
  });
});

describe("sendToExtension", () => {
  it("sends the token in the message body to the allowed extension", async () => {
    const rt = fakeRuntime({ [DEV_EXTENSION_ID]: () => ({ ok: true }) });
    expect(await sendToExtension(rt, DEV_EXTENSION_ID, STATE, "ey.token")).toBe("signed-in");
    expect(rt.sent).toEqual([[DEV_EXTENSION_ID, { type: SIGNIN, state: STATE, firebaseToken: "ey.token" }]]);
  });

  it("refuses an ID that is not on the list, without sending", async () => {
    const rt = fakeRuntime({ [OTHER]: () => ({ ok: true }) });
    expect(await sendToExtension(rt, OTHER, STATE, "ey.token")).toBe("no-extension");
    expect(rt.sent).toEqual([]);
  });

  it("reports the extension's refusal", async () => {
    const rt = fakeRuntime({ [DEV_EXTENSION_ID]: () => ({ ok: false, error: "state" }) });
    expect(await sendToExtension(rt, DEV_EXTENSION_ID, STATE, "ey.token")).toBe("refused");
  });
});
