// ============================================
// ToneSelector Component - Tone Selection Grid
// ============================================

"use client";

import React from "react";
import { motion } from "framer-motion";
import type { ToneType } from "@/lib/api-types";

interface ToneOption {
  value: ToneType;
  label: string;
  icon: string;
  description: string;
}

interface ToneSelectorProps {
  selectedTone: ToneType;
  onToneSelect: (tone: ToneType) => void;
  className?: string;
}

const toneOptions: ToneOption[] = [
  {
    value: "formal",
    label: "Formal",
    icon: "👔",
    description: "Professional and business-appropriate language",
  },
  {
    value: "simple",
    label: "Simple",
    icon: "✨",
    description: "Easy to understand, clear and concise",
  },
  {
    value: "standard",
    label: "Standard",
    icon: "📝",
    description: "Neutral and balanced writing style",
  },
  {
    value: "longer",
    label: "Longer",
    icon: "📚",
    description: "Expand with more detail and elaboration",
  },
  {
    value: "shorter",
    label: "Shorter",
    icon: "⚡",
    description: "Condense for brevity and impact",
  },
  {
    value: "academic",
    label: "Academic",
    icon: "🎓",
    description: "Scholarly tone with precise terminology",
  },
  {
    value: "funny",
    label: "Funny",
    icon: "😄",
    description: "Humorous and entertaining style",
  },
];

export function ToneSelector({
  selectedTone,
  onToneSelect,
  className = "",
}: ToneSelectorProps) {
  return (
    <div className={`grid grid-cols-2 gap-2 ${className}`}>
      {toneOptions.map((option, index) => (
        <motion.button
          key={option.value}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2, delay: index * 0.03 }}
          onClick={() => onToneSelect(option.value)}
          className={`flex flex-col items-center gap-2 p-3 rounded-lg text-sm transition-all ${
            selectedTone === option.value
              ? "bg-primary text-on-primary shadow-md"
              : "bg-background border border-border text-foreground hover:bg-surface-hover hover:border-border-strong"
          }`}
        >
          <span className="text-xl">{option.icon}</span>
          <span className="font-medium">{option.label}</span>
          <span
            className={`text-xs text-center leading-tight ${
              selectedTone === option.value
                ? "text-on-primary/80"
                : "text-foreground-tertiary"
            }`}
          >
            {option.description}
          </span>
        </motion.button>
      ))}
    </div>
  );
}

// Compact version for inline display
interface ToneSelectorCompactProps {
  selectedTone: ToneType;
  onToneSelect: (tone: ToneType) => void;
  className?: string;
}

export function ToneSelectorCompact({
  selectedTone,
  onToneSelect,
  className = "",
}: ToneSelectorCompactProps) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {toneOptions.map((option) => (
        <button
          key={option.value}
          onClick={() => onToneSelect(option.value)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
            selectedTone === option.value
              ? "bg-primary text-on-primary shadow-sm"
              : "bg-background border border-border text-foreground hover:bg-surface-hover"
          }`}
        >
          <span>{option.icon}</span>
          {option.label}
        </button>
      ))}
    </div>
  );
}
