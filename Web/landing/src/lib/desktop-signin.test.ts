import { describe, expect, it, vi } from "vitest";
import { loopbackTarget, submitToLoopback, PORT_MAX, PORT_MIN } from "./desktop-signin";

const STATE = "0123456789abcdef0123456789abcdef";

describe("loopbackTarget", () => {
  it("accepts the app's port range and state", () => {
    expect(loopbackTarget(String(PORT_MIN), STATE)).toEqual({ action: `http://127.0.0.1:${PORT_MIN}/callback`, state: STATE });
    expect(loopbackTarget(String(PORT_MAX), STATE)?.action).toBe(`http://127.0.0.1:${PORT_MAX}/callback`);
  });

  it("refuses ports outside 49152-65535", () => {
    for (const port of ["3000", "8080", "49151", "65536", "99999", "1024", "0", "-1", "4915a", "49152 ", "+49152", "4.9e4"]) {
      expect(loopbackTarget(port, STATE)).toBeNull();
    }
    expect(loopbackTarget(null, STATE)).toBeNull();
  });

  it("refuses a missing, short or odd state", () => {
    expect(loopbackTarget("50000", null)).toBeNull();
    expect(loopbackTarget("50000", "aaaaaaaaaaaaaaaa")).toBeNull();
    expect(loopbackTarget("50000", `${STATE}&firebaseToken=x`)).toBeNull();
    expect(loopbackTarget("50000", "a".repeat(129))).toBeNull();
  });
});

describe("submitToLoopback", () => {
  it("POSTs state and token in the form body, never in the URL", () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    const target = loopbackTarget("50000", STATE)!;
    submitToLoopback(target, "ey.token");
    const form = document.querySelector("form")!;
    expect(submit).toHaveBeenCalledTimes(1);
    expect(form.method).toBe("post");
    expect(form.action).toBe("http://127.0.0.1:50000/callback");
    expect(form.action).not.toContain("token");
    const fields = Object.fromEntries(new FormData(form).entries());
    expect(fields).toEqual({ state: STATE, firebaseToken: "ey.token" });
    submit.mockRestore();
  });
});
