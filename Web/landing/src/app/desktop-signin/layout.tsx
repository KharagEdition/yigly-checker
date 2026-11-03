import type { Metadata } from "next";

// Opened by Yigly Desktop only; keep it out of search results.
export const metadata: Metadata = {
  title: "Sign in to Yigly Desktop",
  robots: { index: false, follow: false },
};

export default function DesktopSignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
