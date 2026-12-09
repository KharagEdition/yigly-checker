import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { AnalyticsTracker } from "@/components/AnalyticsTracker";
import { LocaleProvider } from "@/lib/i18n";
import { Toaster } from "react-hot-toast";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { SITE_URL, SITE_NAME, SITE_TITLE, SITE_DESCRIPTION, PUBLISHER } from "@/lib/site";
import { SiteStructuredData } from "@/components/seo/StructuredData";

// The fonts are files in ./fonts (next/font/local), not next/font/google: a production build must
// never need a live answer from Google Fonts. On 2026-11-12 Google returned a font file address
// without an extension and the Netlify build failed inside the Google loader. Licences (SIL OFL
// 1.1) are next to the files. next/font needs literal values here, so nothing is shared in constants.

// Geist and Geist Mono: the full variable fonts from the `geist` npm package, 1.9.2.
const geistSans = localFont({
  src: "./fonts/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

// Only code-like elements use it (Tailwind's font-mono), so it is not preloaded on every page.
const geistMono = localFont({
  src: "./fonts/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  preload: false,
});

// Noto Serif Tibetan (v24) exactly as Google Fonts serves it: one file per subset, each limited to
// its unicode-range, at weights 400, 600 and 700. `--font-tibetan` (globals.css) lists the three,
// so a character is drawn from the first subset that covers it. No fallback metrics: a
// metric-adjusted fallback would sit before the Latin subsets in that list and take their characters.
const tibetan = localFont({
  src: [
    { path: "./fonts/NotoSerifTibetan-tibetan.woff2", weight: "400" },
    { path: "./fonts/NotoSerifTibetan-tibetan.woff2", weight: "600" },
    { path: "./fonts/NotoSerifTibetan-tibetan.woff2", weight: "700" },
  ],
  variable: "--font-tibetan-bo",
  declarations: [{ prop: "unicode-range", value: "U+0F00-0FFF, U+200C-200D, U+25CC, U+3008-300B" }],
  adjustFontFallback: false,
});

const tibetanLatin = localFont({
  src: [
    { path: "./fonts/NotoSerifTibetan-latin.woff2", weight: "400" },
    { path: "./fonts/NotoSerifTibetan-latin.woff2", weight: "600" },
    { path: "./fonts/NotoSerifTibetan-latin.woff2", weight: "700" },
  ],
  variable: "--font-tibetan-latin",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
  preload: false,
  adjustFontFallback: false,
});

const tibetanLatinExt = localFont({
  src: [
    { path: "./fonts/NotoSerifTibetan-latin-ext.woff2", weight: "400" },
    { path: "./fonts/NotoSerifTibetan-latin-ext.woff2", weight: "600" },
    { path: "./fonts/NotoSerifTibetan-latin-ext.woff2", weight: "700" },
  ],
  variable: "--font-tibetan-latin-ext",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
  preload: false,
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  publisher: PUBLISHER.name,
  creator: PUBLISHER.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: { index: true, follow: true },
  // Search Console / Bing Webmaster verification (set at build time).
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION
      ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION }
      : undefined,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme is set before paint (no light flash for dark users), so the
    // server-rendered <html> legitimately differs from the client's.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${tibetan.variable} ${tibetanLatin.variable} ${tibetanLatinExt.variable} antialiased`}
      >
        <SiteStructuredData />
        <LocaleProvider>
        <AuthProvider>
          <AnalyticsTracker />
          {children}
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 4000,
              style: {
                background: "var(--color-surface-elevated)",
                color: "var(--color-foreground)",
                border: "1px solid var(--color-border)",
                borderRadius: "8px",
                padding: "12px 16px",
              },
              success: {
                iconTheme: {
                  primary: "var(--color-success)",
                  secondary: "var(--color-background)",
                },
              },
              error: {
                iconTheme: {
                  primary: "var(--color-error)",
                  secondary: "var(--color-background)",
                },
              },
            }}
          />
        </AuthProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
