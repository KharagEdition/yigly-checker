import type { StaffMe, StaffRole } from "../../../shared/analytics-contract";
import { ApiError } from "../api/client";

/** What the app shows after sign-in, decided from the backend's answer to `/me`. */
export type Access =
  | { kind: "staff"; me: StaffMe }
  | { kind: "signed_out" }
  | { kind: "not_staff"; message: string }
  | { kind: "error"; message: string; requestId: string | null };

const ROLES: readonly StaffRole[] = ["analyst", "admin", "owner"];

/**
 * The server is the only judge of who is staff; this just turns its answer into a screen. A `/me`
 * reply with an unknown role is treated as "no access", never as the lowest role.
 */
export function classifyAccess(result: { me: unknown } | { error: unknown }): Access {
  if ("error" in result) {
    const e = result.error;
    if (e instanceof ApiError) {
      if (e.status === 401) return { kind: "signed_out" };
      if (e.status === 403) {
        return {
          kind: "not_staff",
          message:
            e.code === "ROLE_REQUIRED"
              ? "Your account does not have an analytics role. Ask the owner to give you the analyst role."
              : "This account is not Yigly staff. Sign in with your staff Google account.",
        };
      }
      return { kind: "error", message: e.message, requestId: e.requestId };
    }
    return { kind: "error", message: "Could not reach the analytics server. Check your connection and try again.", requestId: null };
  }
  const me = result.me as Partial<StaffMe> | null;
  if (!me || typeof me.uid !== "string" || !ROLES.includes(me.role as StaffRole)) {
    return { kind: "not_staff", message: "The server did not return a staff role for this account." };
  }
  return {
    kind: "staff",
    me: {
      uid: me.uid,
      email: String(me.email ?? ""),
      role: me.role as StaffRole,
      // Only owner/admin may read texts, whatever the flag says (the server checks again).
      canRevealText: me.canRevealText === true && (me.role === "owner" || me.role === "admin"),
    },
  };
}
