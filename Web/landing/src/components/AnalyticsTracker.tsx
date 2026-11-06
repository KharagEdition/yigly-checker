"use client";

// ============================================
// AnalyticsTracker — app_opened on load (once the first screen is known), screen_viewed on each page, and cta_clicked for
// any link or button marked data-cta="id" (data-cta-location="where" is optional).
// Renders nothing. docs/design/FEEDBACK-AND-TRACKING.md, Part 2.
// ============================================

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { getScreen, markPaywallTrigger, setAnalyticsUser, setScreen, track, trackAppOpened } from "@/lib/analytics";
import { loadProfile } from "@/lib/profile-store";

/** The screen name for a page: editor, profile, sign_in, home, tool_<slug>, … */
function screenFor(pathname: string, signedIn: boolean): string {
  if (pathname === "/") return "home";
  if (pathname === "/writing") return signedIn ? "editor" : "sign_in";
  if (pathname === "/writing/profile") return signedIn ? "profile" : "sign_in";
  // Every other page is a tool page (/[tool]); unknown paths are 404s.
  const slug = pathname.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "_").toLowerCase();
  return slug ? `tool_${slug}` : "home";
}

let appOpened = false;

export function AnalyticsTracker() {
  const pathname = usePathname();
  const { isAuthenticated, isLoading, user } = useAuth();
  const uid = isAuthenticated ? (user?.uid ?? null) : null;

  // Tell analytics who is here; signed in, it waits for the profile's consent.
  useEffect(() => {
    if (isLoading) return;
    setAnalyticsUser(uid);
    if (uid) loadProfile();
  }, [uid, isLoading]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-cta]");
      if (!el) return;
      track("cta_clicked", { cta: el.getAttribute("data-cta"), location: el.getAttribute("data-cta-location") ?? getScreen() ?? null });
      const trigger = el.getAttribute("data-paywall-trigger");
      if (trigger === "limit" || trigger === "menu" || trigger === "feature") markPaywallTrigger(trigger);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  // One screen_viewed per page (after sign-in state is known, so /writing is editor or sign_in).
  useEffect(() => {
    if (isLoading) return;
    const screen = screenFor(pathname, isAuthenticated);
    const from = getScreen();
    if (screen === from) return;
    setScreen(screen);
    if (!appOpened) {
      appOpened = true;
      trackAppOpened();
    }
    track("screen_viewed", { from: from ?? null }, screen);
  }, [pathname, isAuthenticated, isLoading]);

  return null;
}
