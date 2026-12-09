import type { Metadata } from "next";

// Opened by the Yigly browser extension only; keep it out of search results.
export const metadata: Metadata = {
  title: "Sign in to the Yigly extension",
  robots: { index: false, follow: false },
};

export default function ExtensionSignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
