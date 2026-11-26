// A panel's footer for the tool tabs (Rewrite, Humanize, Translate). The result buttons (Use this /
// Replace, Copy, "3 more") belong in a footer below the scrolling body, not inside it: inside, the
// scrollbar ran down beside them and past the footer line. The window renders an empty
// `<footer className="panel-foot">` and hands it over through this context; the tool shows its
// buttons there with `InFooter`.

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const FooterSlot = createContext<HTMLElement | null>(null);

/** Shows its children in the window's footer slot; in place when the window has none. */
export function InFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
