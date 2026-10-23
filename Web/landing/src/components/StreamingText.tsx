// ============================================
// StreamingText Component - Streaming Text Display
// ============================================

"use client";

import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";

interface StreamingTextProps {
  text: string;
  isStreaming: boolean;
  className?: string;
  onCopy?: () => void;
  onApply?: () => void;
  showActions?: boolean;
}

export function StreamingText({
  text,
  isStreaming,
  className = "",
  onCopy,
  onApply,
  showActions = true,
}: StreamingTextProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new text arrives
  useEffect(() => {
    if (scrollRef.current && isStreaming) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [text, isStreaming]);

  return (
    <div className={`relative ${className}`}>
      {/* Text content */}
      <div
        ref={scrollRef}
        className="p-4 bg-background border border-border rounded-lg min-h-32 max-h-64 overflow-y-auto"
      >
        {text ? (
          <p className="text-foreground leading-relaxed whitespace-pre-wrap">
            {text}
          </p>
        ) : (
          <p className="text-foreground-tertiary italic">
            Generated content will appear here...
          </p>
        )}

        {/* Streaming cursor */}
        {isStreaming && (
          <motion.span
            animate={{ opacity: [1, 0, 1] }}
            transition={{ duration: 0.8, repeat: Infinity }}
            className="inline-block w-0.5 h-4 bg-primary ml-1 align-middle"
          />
        )}
      </div>

      {/* Action buttons */}
      {showActions && text && !isStreaming && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 flex gap-2"
        >
          {onApply && (
            <button
              onClick={onApply}
              className="flex-1 px-4 py-2 bg-primary text-on-primary rounded-lg hover:bg-primary-hover font-medium transition-colors"
            >
              Use This Content
            </button>
          )}
          {onCopy && (
            <button
              onClick={onCopy}
              className="px-4 py-2 bg-surface border border-border text-foreground-secondary rounded-lg hover:bg-surface-hover font-medium transition-all"
            >
              Copy
            </button>
          )}
        </motion.div>
      )}
    </div>
  );
}

// Typing effect for completed text
interface TypingAnimationProps {
  text: string;
  speed?: number;
  className?: string;
  onComplete?: () => void;
}

export function TypingAnimation({
  text,
  speed = 20,
  className = "",
  onComplete,
}: TypingAnimationProps) {
  const [displayText, setDisplayText] = React.useState<string>("");
  const [isComplete, setIsComplete] = React.useState<boolean>(false);
  const indexRef = React.useRef<number>(0);

  React.useEffect(() => {
    setDisplayText("");
    setIsComplete(false);
    indexRef.current = 0;

    const interval = setInterval(() => {
      if (indexRef.current < text.length) {
        setDisplayText((prev) => prev + text.charAt(indexRef.current));
        indexRef.current++;
      } else {
        setIsComplete(true);
        clearInterval(interval);
        onComplete?.();
      }
    }, speed);

    return () => clearInterval(interval);
  }, [text, speed, onComplete]);

  return (
    <span className={className}>
      {displayText}
      {!isComplete && (
        <motion.span
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 0.8, repeat: Infinity }}
          className="inline-block w-0.5 h-4 bg-primary ml-1 align-middle"
        />
      )}
    </span>
  );
}

// Document-style display (like a browser window)
interface DocumentDisplayProps {
  title: string;
  content: string;
  isStreaming?: boolean;
  className?: string;
}

export function DocumentDisplay({
  title,
  content,
  isStreaming = false,
  className = "",
}: DocumentDisplayProps) {
  return (
    <div className={`bg-surface-elevated border border-border rounded-xl overflow-hidden shadow-sm ${className}`}>
      {/* Browser-style header */}
      <div className="flex items-center gap-2 px-4 py-3 bg-surface border-b border-border">
        <div className="flex gap-1.5">
          <div className="w-3 h-3 rounded-full bg-error" />
          <div className="w-3 h-3 rounded-full bg-warning" />
          <div className="w-3 h-3 rounded-full bg-success" />
        </div>
        <div className="flex-1 text-center">
          <span className="text-xs text-foreground-secondary">{title}</span>
        </div>
      </div>

      {/* Content area */}
      <div className="p-6 min-h-48 max-h-96 overflow-y-auto">
        <div className="prose prose-sm max-w-none">
          <p className="text-foreground leading-relaxed whitespace-pre-wrap">
            {content || (
              <span className="text-foreground-tertiary italic">
                Start typing to see your document here...
              </span>
            )}
          </p>
        </div>

        {/* Streaming cursor */}
        {isStreaming && (
          <motion.span
            animate={{ opacity: [1, 0, 1] }}
            transition={{ duration: 0.8, repeat: Infinity }}
            className="inline-block w-0.5 h-4 bg-primary ml-1 align-middle"
          />
        )}
      </div>
    </div>
  );
}
