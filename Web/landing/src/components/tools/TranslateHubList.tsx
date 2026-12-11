"use client";

// The language list on /translate: one card per language with links in both directions, grouped
// by region, with a filter box. Every link is in the server HTML; the filter only hides cards.

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useT, type MessageKey } from "@/lib/i18n";
import type { HubGroup, HubLanguage } from "@/data/translate-pairs";

/** Matches the English or native name, case-insensitively. */
export function matchesLanguage(language: Pick<HubLanguage, "name" | "nativeName">, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || language.name.toLowerCase().includes(q) || language.nativeName.toLowerCase().includes(q);
}

export default function TranslateHubList({ groups }: { groups: HubGroup[] }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const shown = groups
    .map((g) => ({ ...g, languages: g.languages.filter((l) => matchesLanguage(l, query)) }))
    .filter((g) => g.languages.length > 0);

  return (
    <div>
      <label className="relative block max-w-md mb-10">
        <span className="sr-only">{t("tool.translate.filter")}</span>
        <Search size={18} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground-tertiary" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("tool.translate.filter")}
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border bg-surface-elevated text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:border-primary"
        />
      </label>

      {shown.length === 0 && <p className="text-foreground-secondary">{t("tool.translate.noMatch", { q: query.trim() })}</p>}

      {shown.map((g) => (
        <section key={g.region} className="mb-12">
          <h2 className="text-2xl font-bold text-foreground tracking-tight mb-5">{t(`tool.translate.region.${g.region}` as MessageKey)}</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {g.languages.map((l) => (
              <li key={l.to.href} className="border border-border rounded-xl p-4 bg-surface-elevated">
                <p className="font-semibold text-foreground">
                  {l.name}
                  {l.nativeName !== l.name && (
                    <span dir="auto" className="ml-2 font-normal text-foreground-secondary">
                      {l.nativeName}
                    </span>
                  )}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <Link href={l.to.href} className="text-primary hover:underline">
                    {l.to.label}
                  </Link>
                  <Link href={l.from.href} className="text-primary hover:underline">
                    {l.from.label}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
