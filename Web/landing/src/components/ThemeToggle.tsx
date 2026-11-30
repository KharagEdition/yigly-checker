"use client";

// ============================================
// ThemeToggle - Light / dark switch
// ============================================

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { useT } from "@/lib/i18n";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const t = useT();
  // null until mounted: the server can't know the theme, so render a neutral button first.
  const [theme, setThemeState] = useState<Theme | null>(null);

  useEffect(() => {
    setThemeState(getTheme());
  }, []);

  const toggle = () => {
    const next: Theme = getTheme() === "dark" ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  };

  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? t("theme.toLight") : t("theme.toDark")}
      title={isDark ? t("theme.light") : t("theme.dark")}
      className={`inline-flex items-center justify-center w-9 h-9 rounded-md text-foreground-secondary hover:text-foreground hover:bg-interactive-hover transition-all ${className}`}
    >
      {theme === null ? (
        <span className="w-[18px] h-[18px]" />
      ) : isDark ? (
        <Sun size={18} />
      ) : (
        <Moon size={18} />
      )}
    </button>
  );
}
