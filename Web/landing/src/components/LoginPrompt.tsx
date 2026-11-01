// ============================================
// LoginPrompt Component - Auth Required Screen
// ============================================

"use client";

import React from "react";
import { motion } from "framer-motion";
import { LogIn, Sparkles, CheckCircle2 } from "lucide-react";
import { useT } from "@/lib/i18n";

interface LoginPromptProps {
  onSignIn: () => Promise<void>;
  isLoading?: boolean;
  className?: string;
}

export function LoginPrompt({
  onSignIn,
  isLoading = false,
  className = "",
}: LoginPromptProps) {
  const t = useT();
  return (
    <div
      className={`flex items-center justify-center min-h-[50vh] ${className}`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="max-w-md w-full mx-auto px-6"
      >
        <div className="bg-surface-elevated border border-border rounded-2xl p-8 text-center shadow-sm">
          {/* Icon */}
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-subtle mb-6">
            <LogIn size={32} className="text-primary" />
          </div>

          {/* Title */}
          <h2 className="text-2xl font-semibold text-foreground mb-3">
            {t("login.title")}
          </h2>

          {/* Description */}
          <p className="text-foreground-secondary mb-8 leading-relaxed">
            {t("login.body")}
          </p>

          {/* Features list */}
          <div className="grid grid-cols-2 gap-3 mb-8 text-left">
            <div className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-success flex-shrink-0 mt-0.5" />
              <span className="text-sm text-foreground-secondary">
                {t("login.grammar")}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-success flex-shrink-0 mt-0.5" />
              <span className="text-sm text-foreground-secondary">
                {t("login.tone")}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-success flex-shrink-0 mt-0.5" />
              <span className="text-sm text-foreground-secondary">
                {t("login.translation")}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-success flex-shrink-0 mt-0.5" />
              <span className="text-sm text-foreground-secondary">
                {t("login.generation")}
              </span>
            </div>
          </div>

          {/* Sign in button */}
          <button
            onClick={onSignIn}
            disabled={isLoading}
            className="w-full px-6 py-3 bg-primary text-on-primary rounded-xl hover:bg-primary-hover active:bg-primary-active disabled:opacity-50 disabled:cursor-not-allowed transition-all font-medium shadow-sm flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                {t("auth.signingIn")}
              </>
            ) : (
              <>
                <Sparkles size={18} />
                {t("login.withGoogle")}
              </>
            )}
          </button>

          {/* Free tier notice */}
          <p className="mt-4 text-xs text-foreground-secondary">
            {t("login.freeNote")}
          </p>
        </div>
      </motion.div>
    </div>
  );
}

// Compact version for inline display
export function LoginPromptCompact({
  onSignIn,
  isLoading = false,
}: {
  onSignIn: () => Promise<void>;
  isLoading?: boolean;
}) {
  const t = useT();
  return (
    <div className="bg-surface-elevated border border-border rounded-xl p-6 text-center">
      <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary-subtle mb-4">
        <LogIn size={24} className="text-primary" />
      </div>
      <h3 className="text-lg font-semibold text-foreground mb-2">
        {t("login.requiredTitle")}
      </h3>
      <p className="text-sm text-foreground-secondary mb-4">
        {t("login.requiredBody")}
      </p>
      <button
        onClick={onSignIn}
        disabled={isLoading}
        className="w-full px-4 py-2 bg-primary text-on-primary rounded-lg hover:bg-primary-hover disabled:opacity-50 transition-colors font-medium flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <>
            <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
            {t("auth.signingIn")}
          </>
        ) : (
          <>
            <Sparkles size={16} />
            {t("login.withGoogle")}
          </>
        )}
      </button>
    </div>
  );
}
