// ============================================
// CorrectionCard Component - Grammar Correction Display
// ============================================

"use client";

import React from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check } from "lucide-react";

/** Correction as displayed/applied in the editor (mapped from the API's Correction). */
export interface UiCorrection {
  id: number;
  type: string;
  severity: string;
  /** Character offsets into the checked text (end exclusive). */
  start: number;
  end: number;
  original: string;
  suggestion: string;
  explanation: string;
}

interface CorrectionCardProps {
  correction: UiCorrection;
  onApply: () => void;
  onIgnore: () => void;
  index?: number;
}

export function CorrectionCard({
  correction,
  onApply,
  onIgnore,
  index = 0,
}: CorrectionCardProps) {
  const isHighSeverity = correction.severity === "high";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05 }}
      className="bg-background border border-border rounded-lg p-4 hover:border-border-strong transition-all"
    >
      <div className="flex items-start gap-3">
        {/* Icon */}
        <div
          className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${
            isHighSeverity
              ? "bg-error-subtle text-error"
              : "bg-warning-subtle text-warning"
          }`}
        >
          <AlertTriangle size={16} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-semibold text-foreground uppercase tracking-wide">
              {correction.type}
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full ${
                isHighSeverity
                  ? "bg-error-subtle text-error"
                  : "bg-warning-subtle text-warning"
              }`}
            >
              {correction.severity}
            </span>
          </div>

          {/* Comparison */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="inline-flex items-center px-2 py-1 bg-error-subtle text-error rounded text-sm font-medium">
              {correction.original}
            </span>
            <span className="text-foreground-tertiary">→</span>
            <span className="inline-flex items-center px-2 py-1 bg-success-subtle text-success rounded text-sm font-medium">
              {correction.suggestion}
            </span>
          </div>

          {/* Explanation */}
          <p className="text-xs text-foreground-secondary leading-relaxed mb-3">
            {correction.explanation}
          </p>

          {/* Actions */}
          <div className="flex gap-2">
            <button
              onClick={onApply}
              className="px-3 py-1.5 text-xs bg-primary text-on-primary rounded-md hover:bg-primary-hover font-medium transition-colors flex items-center gap-1"
            >
              <Check size={14} />
              Apply Fix
            </button>
            <button
              onClick={onIgnore}
              className="px-3 py-1.5 text-xs bg-surface border border-border text-foreground-secondary rounded-md hover:bg-surface-hover font-medium transition-all"
            >
              Ignore
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// Grouped corrections display
interface CorrectionGroupProps {
  type: string;
  severity: string;
  corrections: UiCorrection[];
  onApply: (correction: UiCorrection) => void;
  onIgnore: (id: number) => void;
}

export function CorrectionGroup({
  type,
  severity,
  corrections,
  onApply,
  onIgnore,
}: CorrectionGroupProps) {
  const isHighSeverity = severity === "high";

  return (
    <div className="bg-background border border-border rounded-lg overflow-hidden">
      {/* Group header */}
      <div
        className={`px-4 py-2 flex items-center gap-2 ${
          isHighSeverity ? "bg-error-subtle" : "bg-warning-subtle"
        }`}
      >
        <AlertTriangle size={16} className={isHighSeverity ? "text-error" : "text-warning"} />
        <span className="font-semibold text-foreground capitalize">{type}</span>
        <span className="text-xs px-2 py-0.5 bg-white/20 rounded-full">
          {corrections.length}
        </span>
      </div>

      {/* Corrections list */}
      <div className="p-4 space-y-3">
        {corrections.map((correction) => (
          <div
            key={correction.id}
            className="flex items-start gap-3 pb-3 border-b border-border-subtle last:border-0 last:pb-0"
          >
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="inline-flex items-center px-2 py-0.5 bg-error-subtle text-error rounded text-sm">
                  {correction.original}
                </span>
                <span className="text-foreground-tertiary">→</span>
                <span className="inline-flex items-center px-2 py-0.5 bg-success-subtle text-success rounded text-sm">
                  {correction.suggestion}
                </span>
              </div>
              <p className="text-xs text-foreground-secondary">
                {correction.explanation}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => onApply(correction)}
                className="px-2 py-1 text-xs bg-primary text-on-primary rounded hover:bg-primary-hover"
              >
                Apply
              </button>
              <button
                onClick={() => onIgnore(correction.id)}
                className="px-2 py-1 text-xs bg-surface border border-border text-foreground-secondary rounded hover:bg-surface-hover"
              >
                Ignore
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
