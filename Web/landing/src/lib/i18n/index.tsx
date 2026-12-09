"use client";

// ============================================
// Interface language: English or Tibetan.
//
// The choice is saved on the device and set on <html lang>. Pages render in English on
// the server and switch after load. Messages live in ./messages/*, one file per area;
// each Tibetan dictionary must have every key its English one has (checked by TypeScript).
// ============================================

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { localNumber } from "../numbers";
import { editorMessages } from "./messages/editor";
import { siteMessages } from "./messages/site";
import { profileMessages } from "./messages/profile";
import { authMessages } from "./messages/auth";
import { feedbackMessages } from "./messages/feedback";
import { handoffMessages } from "./messages/handoff";
import { dictionaryMessages } from "./messages/dictionary";
import { toolMessages } from "./messages/tools";

export type Locale = "en" | "bo";
export const LOCALES: { code: Locale; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "bo", label: "བོད་ཡིག", short: "བོད" },
];

const STORAGE_KEY = "yigly.locale";

const en = { ...siteMessages.en, ...editorMessages.en, ...profileMessages.en, ...authMessages.en, ...feedbackMessages.en, ...handoffMessages.en, ...dictionaryMessages.en, ...toolMessages.en };
const bo = { ...siteMessages.bo, ...editorMessages.bo, ...profileMessages.bo, ...authMessages.bo, ...feedbackMessages.bo, ...handoffMessages.bo, ...dictionaryMessages.bo, ...toolMessages.bo };
export type MessageKey = keyof typeof en;
const DICTS: Record<Locale, Record<MessageKey, string>> = { en, bo };

type Vars = Record<string, string | number>;

/**
 * Fills {name} placeholders. A number is a count the interface shows, so Tibetan gets Tibetan digits;
 * a string is inserted as it is (names, email addresses, version strings, typed words).
 */
function format(locale: Locale, template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (!(k in vars)) return m;
    const v = vars[k];
    return locale === "bo" && typeof v === "number" ? localNumber(locale, v) : String(v);
  });
}

interface LocaleValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: MessageKey, vars?: Vars) => string;
}

const LocaleContext = createContext<LocaleValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "bo" || saved === "en") setLocaleState(saved);
    } catch {
      /* storage unavailable: English */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* not saved; lasts for this page */
    }
  }, []);

  const value = useMemo<LocaleValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => format(locale, DICTS[locale][key] ?? DICTS.en[key] ?? String(key), vars),
    }),
    [locale, setLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** English outside a provider (e.g. in tests), so components never crash. */
const FALLBACK: LocaleValue = {
  locale: "en",
  setLocale: () => {},
  t: (key, vars) => format("en", DICTS.en[key] ?? String(key), vars),
};

export function useLocale(): LocaleValue {
  return useContext(LocaleContext) ?? FALLBACK;
}

/** Shorthand: const t = useT(); t("editor.review") */
export function useT() {
  return useLocale().t;
}
