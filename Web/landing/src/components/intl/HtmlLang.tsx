"use client";

// The Japanese, Chinese and Korean pages share the root layout, whose <html lang="en"> is fixed, and
// the interface switch (LocaleProvider) sets it to "en" or "bo" after load. A page whose title and
// text are Japanese must not announce itself as English to a screen reader or the browser, so while
// one of these pages is shown this sets <html lang> to the page's language and keeps it there.
// The server HTML still says "en"; changing that needs a separate root layout for these pages.

import { useEffect } from "react";

export default function HtmlLang({ lang }: { lang: string }) {
  useEffect(() => {
    const root = document.documentElement;
    // What the rest of the site last asked for; put back when the visitor leaves the page.
    let wanted = root.lang;
    root.lang = lang;
    const observer = new MutationObserver(() => {
      if (root.lang === lang) return;
      wanted = root.lang;
      root.lang = lang;
    });
    observer.observe(root, { attributes: true, attributeFilter: ["lang"] });
    return () => {
      observer.disconnect();
      root.lang = wanted;
    };
  }, [lang]);
  return null;
}
