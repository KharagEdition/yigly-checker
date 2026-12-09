// ============================================
// AuthButton Component - Login/Logout Button
// Fixed with proper loading states and avatar handling
// ============================================

"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { LogIn, LogOut, ChevronDown, Coins } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { PLAN_LABEL } from "@/lib/plan-display";
import { localNumber } from "@/lib/numbers";
import type { WordUsage } from "@/lib/api-types";
import { useLocale, useT } from "@/lib/i18n";
import { Avatar } from "@/components/Avatar";
import Link from "next/link";

/** Like wordsLeftText in lib/plan-display, in the interface language. */
function useWordsLeftText() {
  const { t, locale } = useLocale();
  return (usage: WordUsage | null): string => {
    if (!usage) return t("auth.loading");
    if (usage.limit === null) return t("auth.unlimited");
    const n = localNumber(locale, usage.remaining ?? 0);
    return usage.period === "day" ? t("auth.wordsLeftDay", { n }) : t("auth.wordsLeftMonth", { n });
  };
}

interface AuthButtonProps {
  className?: string;
  variant?: "default" | "compact" | "minimal";
}

export function AuthButton({
  className = "",
  variant = "default",
}: AuthButtonProps) {
  const {
    user,
    isAuthenticated,
    isLoading,
    signIn,
    signOut,
    tier,
    plan,
    wordUsage,
    isSigningIn,
  } = useAuth();

  const t = useT();
  const wordsLeftText = useWordsLeftText();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Combined loading state - true during initial load OR sign-in OR sign-out
  const isProcessing = isLoading || isSigningIn || isSigningOut;

  const handleSignIn = async () => {
    try {
      await signIn();
    } catch (error) {
      console.error("Sign in error:", error);
    }
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      setIsDropdownOpen(false);
    } catch (error) {
      console.error("Sign out error:", error);
    } finally {
      setIsSigningOut(false);
    }
  };

  // Show loading skeleton during initial load
  if (isLoading) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <div className="w-8 h-8 rounded-full bg-surface-elevated animate-pulse" />
        <div className="h-4 w-16 bg-surface-elevated rounded animate-pulse" />
      </div>
    );
  }

  // Not signed in - show sign in button
  if (!isAuthenticated) {
    const compact = variant === "compact";
    return (
      <button
        onClick={handleSignIn}
        disabled={isProcessing}
        className={`${compact ? "px-3" : "px-5"} py-2 bg-primary text-on-primary text-sm font-medium rounded-md hover:bg-primary-hover active:bg-primary-active disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm flex items-center gap-2 whitespace-nowrap ${className}`}
      >
        {/* Compact (phone nav bar): no icon, spinner only, so it fits beside the logo in either language. */}
        {isProcessing ? (
          <>
            <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
            {!compact && t("auth.signingIn")}
          </>
        ) : (
          <>
            {!compact && <LogIn size={16} />}
            {t("auth.signIn")}
          </>
        )}
      </button>
    );
  }

  // Signed in - show user menu
  if (variant === "minimal") {
    return (
      <div className={`relative ${className}`}>
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-interactive-hover transition-all"
        >
          <Avatar src={user?.picture} alt={user?.name || "User"} size="md" />
          <ChevronDown
            size={14}
            className={`text-foreground-secondary transition-transform ${
              isDropdownOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <AnimatePresence>
          {isDropdownOpen && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute right-0 mt-2 w-56 bg-surface-elevated border border-border rounded-xl shadow-lg overflow-hidden z-50"
            >
              {/* User info */}
              <div className="p-4 border-b border-border">
                <div className="flex items-center gap-3">
                  <Avatar src={user?.picture} alt={user?.name || "User"} size="lg" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground truncate">
                      {user?.name}
                    </p>
                    <p className="text-xs text-foreground-secondary truncate">
                      {user?.email}
                    </p>
                  </div>
                </div>
              </div>

              {/* Tier badge */}
              <div className="p-4 border-b border-border">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-foreground-secondary">{t("auth.plan")}</span>
                  <span
                    className={`text-xs px-2 py-1 rounded-full font-medium ${
                      tier === "paid"
                        ? "bg-gradient-to-r from-yellow-400 to-orange-500 text-white"
                        : "bg-surface border border-border text-foreground-secondary"
                    }`}
                  >
                    {PLAN_LABEL[plan]}
                  </span>
                </div>
                {wordUsage?.limit !== null && (
                  <div className="flex items-center gap-2 mt-2">
                    <Coins size={14} className="text-foreground-tertiary" />
                    <span className="text-xs text-foreground-secondary">
                      {wordsLeftText(wordUsage)}
                    </span>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="p-2">
                <button
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-foreground-secondary hover:text-error hover:bg-error-subtle rounded-lg transition-all"
                >
                  <LogOut size={16} />
                  {isSigningOut ? t("auth.signingOut") : t("auth.signOut")}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={`relative ${className}`}>
        <button
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="flex items-center gap-2 px-4 py-2 bg-surface-elevated border border-border rounded-lg hover:border-border-strong transition-all"
        >
          <Avatar src={user?.picture} alt={user?.name || "User"} size="md" />
          <span className="text-sm font-medium text-foreground">
            {user?.name?.split(" ")[0]}
          </span>
          <ChevronDown
            size={12}
            className={`text-foreground-secondary transition-transform ${
              isDropdownOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <AnimatePresence>
          {isDropdownOpen && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute right-0 mt-2 w-48 bg-surface-elevated border border-border rounded-lg shadow-lg overflow-hidden z-50"
            >
              <button
                onClick={handleSignOut}
                disabled={isSigningOut}
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-foreground-secondary hover:text-error hover:bg-error-subtle transition-all"
              >
                <LogOut size={16} />
                {t("auth.signOut")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Default variant
  return (
    <div className={`relative ${className}`}>
      <button
        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
        className="flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg hover:bg-primary-hover transition-all"
      >
        <Avatar src={user?.picture} alt={user?.name || "User"} size="md" />
        <span className="text-sm font-medium">{user?.name?.split(" ")[0]}</span>
        <ChevronDown size={14} className="opacity-70" />
      </button>

      <AnimatePresence>
        {isDropdownOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute right-0 mt-2 w-64 bg-surface-elevated border border-border rounded-xl shadow-lg overflow-hidden z-50"
          >
            {/* User info header */}
            <div className="p-4 bg-gradient-to-r from-primary to-primary-hover text-on-primary">
              <div className="flex items-center gap-3">
                <Avatar src={user?.picture} alt={user?.name || "User"} size="xl" className="border-2 border-white/20" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{user?.name}</p>
                  <p className="text-xs text-on-primary/70 truncate">{user?.email}</p>
                </div>
              </div>
            </div>

            {/* Tier and quota */}
            <div className="p-4 border-b border-border">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-foreground-secondary">{t("auth.plan")}</span>
                <span
                  className={`text-xs px-2 py-1 rounded-full font-medium ${
                    tier === "paid"
                      ? "bg-gradient-to-r from-yellow-400 to-orange-500 text-white"
                      : "bg-surface border border-border text-foreground-secondary"
                  }`}
                >
                  {PLAN_LABEL[plan]}
                </span>
              </div>
              {wordUsage?.limit !== null && (
                <div className="flex items-center gap-2">
                  <Coins size={14} className="text-warning" />
                  <span className="text-sm text-foreground">
                    {wordsLeftText(wordUsage)}
                  </span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="p-2">
              <Link
                href="/writing"
                onClick={() => setIsDropdownOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-interactive-hover rounded-lg transition-all"
              >
                {t("nav.writingAssistant")}
              </Link>
              <button
                onClick={handleSignOut}
                disabled={isSigningOut}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-foreground-secondary hover:text-error hover:bg-error-subtle rounded-lg transition-all mt-1"
              >
                <LogOut size={16} />
                {isSigningOut ? t("auth.signingOut") : t("auth.signOut")}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
