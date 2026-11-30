// Site identity used by metadata, sitemap, robots, structured data and llms.txt.
// One place to change the domain or store links.

// The live site. When yiglychecker.com is connected, set NEXT_PUBLIC_SITE_URL to it (and
// redirect the old host there) — canonicals must never point at a domain that doesn't resolve.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://yiglychecker.kharagedition.com").replace(/\/$/, "");

export const SITE_NAME = "Yigly Checker";

/** Default title / description for pages that don't set their own. */
// Keep titles under ~60 characters and descriptions under ~160 (what Google shows).
export const SITE_TITLE = "Yigly Checker – Tibetan Grammar Checker & Translator";
export const SITE_DESCRIPTION =
  "Check Tibetan grammar and spelling, translate Tibetan and English, fix tone and honorifics, and humanize text. Free AI writing assistant on web and Android.";

export const PUBLISHER = {
  name: "Kharag Edition",
  url: "https://kharagedition.com",
};

// yiglychecker.com is not registered (no DNS, no mail), so mail to it bounced and whoever registered
// the domain would receive it. kharagedition.com has mail routing; the Desktop app uses the same address.
export const SUPPORT_EMAIL = "support@kharagedition.com";

export const PRIVACY_URL = "https://kharagedition.github.io/privacy-policy/yigly-checker.html";
export const TERMS_URL = "https://kharagedition.github.io/term-and-condition/yigly-checker.html";

export const ANDROID_PACKAGE = "com.kharagedition.yiglychecker";

/** Absolute URL for a site path ("/writing" -> "<SITE_URL>/writing"). */
export function absoluteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
