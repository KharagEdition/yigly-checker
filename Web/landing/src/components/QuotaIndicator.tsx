// ============================================
// QuotaIndicator Component - Token Quota Display
// Enhanced with smooth UX and visual feedback
// ============================================

"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { Coins, Clock, AlertCircle, Zap, RefreshCw } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { toastSuccess, toastError, toastDismiss, toastLoading } from "@/lib/toast";

interface QuotaIndicatorProps {
  className?: string;
  showDetails?: boolean;
}

export function QuotaIndicator({
  className = "",
  showDetails = false,
}: QuotaIndicatorProps) {
  const { quota, tier, tokensRemaining, refreshQuota, isAuthenticated } =
    useAuth();
  const [timeUntilReset, setTimeUntilReset] = useState<string>("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [prevTokensRemaining, setPrevTokensRemaining] = useState<number | null>(null);

  // Track token changes for animation
  useEffect(() => {
    if (tokensRemaining !== prevTokensRemaining && prevTokensRemaining !== null) {
      // Tokens have changed
    }
    setPrevTokensRemaining(tokensRemaining);
  }, [tokensRemaining, prevTokensRemaining]);

  // Calculate time until UTC midnight reset
  useEffect(() => {
    const calculateTimeUntilReset = () => {
      const now = new Date();
      const utcNow = new Date(now.toUTCString());
      const utcMidnight = new Date(utcNow);
      utcMidnight.setUTCHours(24, 0, 0, 0);

      const diffMs = utcMidnight.getTime() - utcNow.getTime();
      const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
      const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

      setTimeUntilReset(`${diffHrs}h ${diffMins}m`);
    };

    calculateTimeUntilReset();
    const interval = setInterval(calculateTimeUntilReset, 60000); // Update every minute

    return () => clearInterval(interval);
  }, []);

  // Get daily limit and usage from new quota structure
  const { dailyLimit, todayUsage, percentageUsed, isNearLimit, isOverLimit } =
    useMemo(() => {
      if (!quota) {
        return {
          dailyLimit: 0,
          todayUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          percentageUsed: 0,
          isNearLimit: false,
          isOverLimit: false,
        };
      }

      // New quota structure: limits is now a flat object with dailyTokens
      const limit = quota?.limits?.dailyTokens ?? 0;

      // New quota structure: used contains inputTokens, outputTokens, totalTokens
      const usage = quota?.used || {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      };

      const percentage = limit > 0 ? (usage.totalTokens / limit) * 100 : 0;

      return {
        dailyLimit: limit,
        todayUsage: usage,
        percentageUsed: Math.min(percentage, 100),
        isNearLimit: tier === "free" && percentage > 80,
        isOverLimit: quota?.isExceeded || (tier === "free" && percentage >= 100),
      };
    }, [quota, tier]);

  // Handle refresh with visual feedback
  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;

    setIsRefreshing(true);
    const loadingToastId = toastLoading("Refreshing quota...");

    try {
      await refreshQuota();
      toastDismiss(loadingToastId);
      toastSuccess("Quota updated successfully");
    } catch {
      toastDismiss(loadingToastId);
      toastError("Failed to refresh quota. Please try again.");
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, refreshQuota]);

  // Don't show if not authenticated
  if (!isAuthenticated) {
    return null;
  }

  // The backend owns the limit; show a placeholder until it answers instead of a guessed number.
  if (!quota) {
    return (
      <div className={`bg-surface-elevated border border-border rounded-xl p-4 ${className}`} aria-busy="true">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary-subtle flex items-center justify-center">
              <Coins size={20} className="text-primary" />
            </div>
            <div>
              <span className="font-semibold text-foreground">{tier === "paid" ? "Pro Plan" : "Free Plan"}</span>
              <p className="text-sm text-foreground-secondary">Loading your tokens…</p>
            </div>
          </div>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-lg transition-all disabled:opacity-50"
            title="Refresh quota"
          >
            <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
          </button>
        </div>
      </div>
    );
  }

  // Paid tier has unlimited tokens
  if (tier === "paid") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className={`bg-surface-elevated border border-border rounded-xl p-4 ${className}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center shadow-lg shadow-orange-500/20">
              <Zap size={20} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground">Pro Plan</span>
                <span className="text-xs px-2 py-0.5 bg-gradient-to-r from-yellow-400 to-orange-500 text-white rounded-full font-medium shadow-sm">
                  UNLIMITED
                </span>
              </div>
              <p className="text-sm text-foreground-secondary">
                {todayUsage.totalTokens.toLocaleString()} tokens used today
              </p>
            </div>
          </div>
          <motion.button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            title="Refresh quota"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
          </motion.button>
        </div>
      </motion.div>
    );
  }

  // Free tier with limited tokens
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={`bg-surface-elevated border ${isOverLimit ? "border-error" : "border-border"} rounded-xl p-4 ${className}`}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <motion.div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shadow-lg ${
              isOverLimit
                ? "bg-error-subtle shadow-error/20"
                : isNearLimit
                ? "bg-warning-subtle shadow-warning/20"
                : "bg-primary-subtle shadow-primary/20"
            }`}
            animate={isOverLimit ? { scale: [1, 1.05, 1] } : {}}
            transition={{ repeat: isOverLimit ? Infinity : 0, duration: 2 }}
          >
            <Coins
              size={20}
              className={
                isOverLimit
                  ? "text-error"
                  : isNearLimit
                  ? "text-warning"
                  : "text-primary"
              }
            />
          </motion.div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground">Free Plan</span>
              <AnimatePresence mode="wait">
                {isOverLimit && (
                  <motion.span
                    key="over-limit"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    className="text-xs px-2 py-0.5 bg-error-subtle text-error rounded-full font-medium flex items-center gap-1"
                  >
                    <AlertCircle size={12} />
                    Limit Reached
                  </motion.span>
                )}
                {isNearLimit && !isOverLimit && (
                  <motion.span
                    key="near-limit"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    className="text-xs px-2 py-0.5 bg-warning-subtle text-warning rounded-full font-medium flex items-center gap-1"
                  >
                    <AlertCircle size={12} />
                    Low
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <AnimatePresence mode="wait">
              <motion.p
                key={tokensRemaining}
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 5 }}
                className="text-sm text-foreground-secondary"
              >
                <span className="font-medium text-foreground">{tokensRemaining.toLocaleString()}</span>
                {" "}/ {dailyLimit.toLocaleString()} tokens remaining
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        <motion.button
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="p-2 text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          title="Refresh quota"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
        </motion.button>
      </div>

      {/* Progress bar */}
      <div className="mb-3">
        <div className="flex justify-between text-xs text-foreground-secondary mb-1.5">
          <span>Daily Usage</span>
          <span>
            {todayUsage.totalTokens.toLocaleString()} / {dailyLimit.toLocaleString()}{" "}
            <span className={
              isOverLimit ? "text-error" : isNearLimit ? "text-warning" : ""
            }>({Math.round(percentageUsed)}%)</span>
          </span>
        </div>
        <div className="w-full bg-surface rounded-full h-2.5 overflow-hidden shadow-inner">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentageUsed}%` }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className={`h-full rounded-full shadow-sm ${
              isOverLimit
                ? "bg-error"
                : isNearLimit
                ? "bg-warning"
                : "bg-gradient-to-r from-primary to-primary-hover"
            }`}
          />
        </div>
      </div>

      {/* Reset countdown */}
      <div className="flex items-center gap-2 text-xs text-foreground-secondary bg-surface/50 rounded-lg px-3 py-2">
        <Clock size={14} className="text-primary" />
        <span>Resets in <span className="font-medium text-foreground">{timeUntilReset}</span></span>
      </div>

      {/* Detailed breakdown */}
      <AnimatePresence>
        {showDetails && todayUsage.totalTokens > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
            className="mt-4 pt-4 border-t border-border grid grid-cols-3 gap-3"
          >
            <div className="text-center group">
              <motion.div
                key={`input-${todayUsage.inputTokens}`}
                initial={{ scale: 0.8 }}
                animate={{ scale: 1 }}
                className="text-lg font-semibold text-foreground tabular-nums group-hover:text-primary transition-colors"
              >
                {todayUsage.inputTokens.toLocaleString()}
              </motion.div>
              <div className="text-xs text-foreground-secondary">Input</div>
            </div>
            <div className="text-center group">
              <motion.div
                key={`output-${todayUsage.outputTokens}`}
                initial={{ scale: 0.8 }}
                animate={{ scale: 1 }}
                className="text-lg font-semibold text-foreground tabular-nums group-hover:text-primary transition-colors"
              >
                {todayUsage.outputTokens.toLocaleString()}
              </motion.div>
              <div className="text-xs text-foreground-secondary">Output</div>
            </div>
            <div className="text-center group">
              <motion.div
                key={`total-${todayUsage.totalTokens}`}
                initial={{ scale: 0.8 }}
                animate={{ scale: 1 }}
                className="text-lg font-semibold text-foreground tabular-nums group-hover:text-primary transition-colors"
              >
                {todayUsage.totalTokens.toLocaleString()}
              </motion.div>
              <div className="text-xs text-foreground-secondary">Total</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upgrade CTA */}
      <AnimatePresence>
        {isNearLimit && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-4 overflow-hidden"
          >
            <div className="p-3 bg-gradient-to-r from-yellow-400/10 to-orange-500/10 border border-yellow-400/20 rounded-lg">
              <p className="text-sm font-medium text-foreground mb-2 flex items-center gap-2">
                <span className="text-lg">⚡</span>
                Running low on tokens?
              </p>
              <a
                href="#pricing"
                className="text-sm text-primary hover:text-primary-hover font-medium inline-flex items-center gap-1 group"
              >
                Upgrade to Pro for unlimited tokens
                <motion.span
                  animate={{ x: [0, 4, 0] }}
                  transition={{ repeat: Infinity, duration: 1.5 }}
                >
                  →
                </motion.span>
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
