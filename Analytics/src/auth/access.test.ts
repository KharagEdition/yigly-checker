import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { classifyAccess } from "./access";

describe("classifyAccess", () => {
  it("accepts the three staff roles", () => {
    for (const role of ["analyst", "admin", "owner"]) {
      expect(classifyAccess({ me: { uid: "u", email: "e", role, canRevealText: false } }).kind).toBe("staff");
    }
  });

  it("treats an unknown or missing role as no access, never as the lowest role", () => {
    expect(classifyAccess({ me: { uid: "u", email: "e", role: "user" } }).kind).toBe("not_staff");
    expect(classifyAccess({ me: { uid: "u", email: "e" } }).kind).toBe("not_staff");
    expect(classifyAccess({ me: null }).kind).toBe("not_staff");
  });

  it("never lets an analyst read texts even if the flag says so", () => {
    const a = classifyAccess({ me: { uid: "u", email: "e", role: "analyst", canRevealText: true } });
    expect(a.kind === "staff" && a.me.canRevealText).toBe(false);
    const o = classifyAccess({ me: { uid: "u", email: "e", role: "owner", canRevealText: true } });
    expect(o.kind === "staff" && o.me.canRevealText).toBe(true);
    const o2 = classifyAccess({ me: { uid: "u", email: "e", role: "owner" } });
    expect(o2.kind === "staff" && o2.me.canRevealText).toBe(false);
  });

  it("maps API errors to screens", () => {
    expect(classifyAccess({ error: new ApiError(401, "INVALID_TOKEN", "x") }).kind).toBe("signed_out");
    const notStaff = classifyAccess({ error: new ApiError(403, "NOT_STAFF", "x") });
    expect(notStaff).toMatchObject({ kind: "not_staff", message: expect.stringMatching(/not Yigly staff/) });
    expect(classifyAccess({ error: new ApiError(403, "ROLE_REQUIRED", "x") })).toMatchObject({ message: expect.stringMatching(/analyst role/) });
    expect(classifyAccess({ error: new ApiError(500, "INTERNAL", "boom", "r1") })).toEqual({ kind: "error", message: "boom", requestId: "r1" });
    expect(classifyAccess({ error: new TypeError("Failed to fetch") }).kind).toBe("error");
  });
});
