// Words shown in the pill and on the cards (same as the web editor and Android).

import type { Card, IssueType, PillKind } from "./types";
import { type Locale, translate } from "./i18n";

/** An issue type's name in the app's language. */
export function typeLabel(type: IssueType, locale: Locale = "en"): string {
  return translate(locale, `type.${type}`);
}

/** Tibetan script: cards use the Tibetan font and line height. */
export function isTibetan(text: string): boolean {
  return /[ༀ-࿿]/.test(text);
}

/** What the pill says. */
export function pillLabel(kind: PillKind, count: number, locale: Locale = "en"): string {
  switch (kind) {
    case "checking":
      return translate(locale, "pill.checking");
    case "found":
      return count === 1 ? translate(locale, "pill.fix") : translate(locale, "pill.fixes", { n: count });
    case "all_good":
      return translate(locale, "pill.allGood");
    case "error":
      return translate(locale, "pill.retry");
    case "signed_out":
      return translate(locale, "pill.signIn");
    default:
      return translate(locale, "pill.check");
  }
}

/** How a card shows the change: replace, add or remove. */
export function changeKind(card: Card): "replace" | "add" | "remove" {
  if (!card.word.before.trim() && card.word.after.trim()) return "add";
  if (card.word.before.trim() && !card.word.after.trim()) return "remove";
  return "replace";
}
