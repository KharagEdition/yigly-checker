"use client";

// "Tibetan to Hindi" / "Hindi to Tibetan" with the language name in the interface language.

import { useT } from "@/lib/i18n";
import { translateLangKey, type TopTranslateLanguage } from "@/data/site-nav";

export function TranslatePairLabel({ code, direction }: { code: TopTranslateLanguage; direction: "from-tibetan" | "to-tibetan" }) {
  const t = useT();
  const lang = t(translateLangKey(code));
  return <>{t(direction === "from-tibetan" ? "translate.fromTibetan" : "translate.toTibetan", { lang })}</>;
}
