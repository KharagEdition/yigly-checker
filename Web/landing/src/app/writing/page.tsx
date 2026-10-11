// ============================================
// Writing Page - AI Writing Assistant
// ============================================

"use client";

import React, { useState, useCallback } from "react";
import {
  Download,
  Copy,
  Check,
  Wand2,
  Languages,
  FileText,
  Sparkles,
  CheckCircle2,
  StopCircle,
  Feather,
  Crown,
} from "lucide-react";
import Link from "next/link";
import toast from "react-hot-toast";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { LoginPrompt } from "@/components/LoginPrompt";
import { QuotaIndicator } from "@/components/QuotaIndicator";
import { CorrectionCard, type UiCorrection } from "@/components/CorrectionCard";
import { ToneSelectorCompact } from "@/components/ToneSelector";
import { StreamingText } from "@/components/StreamingText";
import { useAuth } from "@/contexts/AuthContext";
import type { ContentStyle as ApiContentStyle, HumanizeVoice, ToneType } from "@/lib/api-types";
import { apiClient, estimateTokens } from "@/lib/api-client";

// --------------------------------------------
// Type Definitions
// --------------------------------------------

interface TextAreaStyle {
  fontSize: string;
  fontFamily: string;
}

type ActiveFeature = "grammar" | "tone" | "humanize" | "translate" | "generate";

interface ContentStyle {
  value: ApiContentStyle;
  label: string;
  icon: string;
  description: string;
}

// --------------------------------------------
// Constants
// --------------------------------------------

const LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto-detect" },
  { value: "english", label: "English" },
  { value: "tibetan", label: "Tibetan" },
  { value: "spanish", label: "Spanish" },
  { value: "french", label: "French" },
  { value: "german", label: "German" },
  { value: "chinese", label: "Chinese" },
  { value: "japanese", label: "Japanese" },
  { value: "korean", label: "Korean" },
  { value: "hindi", label: "Hindi" },
  { value: "arabic", label: "Arabic" },
];

const CONTENT_STYLES: ContentStyle[] = [
  { value: "standard", label: "Standard", icon: "📝", description: "Balanced and clear" },
  { value: "formal", label: "Formal", icon: "👔", description: "Professional tone" },
  { value: "simple", label: "Simple", icon: "✨", description: "Easy to understand" },
  { value: "academic", label: "Academic", icon: "🎓", description: "Scholarly style" },
  { value: "creative", label: "Creative", icon: "🎨", description: "Engaging and unique" },
];

const HUMANIZE_VOICES: { value: HumanizeVoice; label: string; description: string }[] = [
  { value: "natural", label: "Natural", description: "Warm · Everyday" },
  { value: "scholar", label: "Scholar", description: "Precise · Formal" },
  { value: "storyteller", label: "Storyteller", description: "Vivid · Flowing" },
  { value: "concise", label: "Concise", description: "Short · Direct" },
  { value: "custom", label: "My voice", description: "From your sample" },
];

/** Must match the backend's limits for a usable style sample. */
const MIN_VOICE_SAMPLE_LENGTH = 50;
const MAX_VOICE_SAMPLE_LENGTH = 1500;

// --------------------------------------------
// Main Component
// --------------------------------------------

export default function WritingPage() {
  const { isAuthenticated, signIn, tier, tokensRemaining, refreshQuota, deductQuota, isSigningIn } =
    useAuth();

  // Text state
  const [text, setText] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const [sourceLanguage, setSourceLanguage] = useState<string>("english");

  // Feature state
  const [activeFeature, setActiveFeature] = useState<ActiveFeature>("grammar");
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // Grammar state
  const [corrections, setCorrections] = useState<UiCorrection[]>([]);
  const [stats, setStats] = useState<{
    correctness: number;
    clarity: number;
    engagement: number;
    delivery: number;
  }>({
    correctness: 0,
    clarity: 0,
    engagement: 0,
    delivery: 0,
  });

  // Tone state
  const [selectedTone, setSelectedTone] = useState<ToneType>("formal");
  const [toneSamples, setToneSamples] = useState<string[]>([]);

  // Humanize state (Premium)
  const [humanizeVoice, setHumanizeVoice] = useState<HumanizeVoice>("natural");
  const [voiceSample, setVoiceSample] = useState<string>("");
  const [humanizedText, setHumanizedText] = useState<string>("");
  const isPremium = tier === "paid";

  // Translation state
  const [targetLanguage, setTargetLanguage] = useState<string>("spanish");
  const [translatedText, setTranslatedText] = useState<string>("");
  const [detectedLanguage, setDetectedLanguage] = useState<string>("");

  // Content generation state
  const [contentPrompt, setContentPrompt] = useState<string>("");
  const [contentStyle, setContentStyle] = useState<ApiContentStyle>("standard");
  const [contentMaxLength, setContentMaxLength] = useState<number>(500);
  const [generatedContent, setGeneratedContent] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState<boolean>(false);

  // Text area styling
  const [textAreaStyle, setTextAreaStyle] = useState<TextAreaStyle>({
    fontSize: "1rem",
    fontFamily: "sans-serif",
  });

  // --------------------------------------------
  // API Functions
  // --------------------------------------------

  const checkGrammar = async (): Promise<void> => {
    if (!text.trim()) return;

    // Check quota for free tier
    if (tier === "free") {
      const estimate = estimateTokens(text, "grammar", sourceLanguage);
      if (estimate.total > tokensRemaining) {
        toast.error(
          `Insufficient tokens. Estimated cost: ${estimate.total} tokens. Remaining: ${tokensRemaining}`
        );
        return;
      }
    }

    setIsProcessing(true);
    try {
      const result = await apiClient.checkGrammar({
        text,
        language: sourceLanguage,
      });

      // The API trims the text before checking, so its offsets are relative
      // to the trimmed text; shift them back onto the editor's text.
      const lead = text.length - text.trimStart().length;
      const formattedCorrections: UiCorrection[] = result.corrections.map(
        (corr, index) => ({
          id: index + 1,
          type: corr.error_type || "grammar",
          severity: "medium",
          start: corr.start_index + lead,
          end: corr.end_index + lead,
          original: corr.original,
          suggestion: corr.replacement,
          explanation: corr.explanation,
        })
      );

      setCorrections(formattedCorrections);
      setStats({
        correctness: Math.max(70, 100 - formattedCorrections.length * 5),
        clarity: Math.max(70, 95 - formattedCorrections.length * 3),
        engagement: Math.max(70, 90 - formattedCorrections.length * 2),
        delivery: Math.max(70, 85 - formattedCorrections.length),
      });

      // Fetch actual quota from server after successful call
      if (tier === "free") {
        await refreshQuota();
      }

      if (formattedCorrections.length === 0) {
        toast.success("No issues found! Your text looks great.");
      } else {
        toast.success(`Found ${formattedCorrections.length} issue(s) to review.`);
      }
    } catch (error) {
      console.error("Grammar check error:", error);
      toast.error(error instanceof Error ? error.message : "Grammar check failed");
      setCorrections([]);
      setStats({ correctness: 0, clarity: 0, engagement: 0, delivery: 0 });
    } finally {
      setIsProcessing(false);
    }
  };

  const adjustTone = async (): Promise<void> => {
    if (!text.trim()) return;

    // Check quota for free tier
    if (tier === "free") {
      const estimate = estimateTokens(text, "tone", sourceLanguage);
      if (estimate.total > tokensRemaining) {
        toast.error(
          `Insufficient tokens. Estimated cost: ${estimate.total} tokens. Remaining: ${tokensRemaining}`
        );
        return;
      }
    }

    setIsProcessing(true);
    try {
      const result = await apiClient.adjustTone({
        text,
        tone: selectedTone,
        language: sourceLanguage,
        variations: 3,
      });

      setToneSamples(result.variations || []);

      // Optimistically deduct quota
      if (tier === "free") {
        const estimate = estimateTokens(text, "tone", sourceLanguage);
        deductQuota(estimate.total);
      }

      if (result.variations?.length > 0) {
        toast.success(`Generated ${result.variations.length} tone variations.`);
      }
    } catch (error) {
      console.error("Tone adjustment error:", error);
      toast.error(error instanceof Error ? error.message : "Tone adjustment failed");
      setToneSamples([]);
    } finally {
      setIsProcessing(false);
    }
  };

  const humanizeText = async (): Promise<void> => {
    if (!text.trim()) return;

    if (!isPremium) {
      toast.error("The Humanizer is available on the Premium plan.");
      return;
    }
    if (humanizeVoice === "custom" && voiceSample.trim().length < MIN_VOICE_SAMPLE_LENGTH) {
      toast.error(`Add a writing sample of at least ${MIN_VOICE_SAMPLE_LENGTH} characters for "My voice".`);
      return;
    }

    setIsProcessing(true);
    try {
      const result = await apiClient.humanize({
        text,
        voice: humanizeVoice,
        voiceSample: humanizeVoice === "custom" ? voiceSample.trim() : undefined,
        // Always let the server detect the language: the editor's language picker
        // defaults to English, and the rewrite is locked to the given language.
        language: "auto",
      });
      setHumanizedText(result.humanized || "");
      toast.success("Rewrite ready.");
    } catch (error) {
      console.error("Humanize error:", error);
      toast.error(error instanceof Error ? error.message : "Humanize failed");
      setHumanizedText("");
    } finally {
      setIsProcessing(false);
    }
  };

  const translateText = async (): Promise<void> => {
    if (!text.trim()) return;

    // Check quota for free tier
    if (tier === "free") {
      const estimate = estimateTokens(text, "translation", sourceLanguage);
      if (estimate.total > tokensRemaining) {
        toast.error(
          `Insufficient tokens. Estimated cost: ${estimate.total} tokens. Remaining: ${tokensRemaining}`
        );
        return;
      }
    }

    setIsProcessing(true);
    try {
      const result = await apiClient.translate({
        text,
        sourceLang: sourceLanguage,
        targetLang: targetLanguage,
      });

      setTranslatedText(result.translated_text || "");
      setDetectedLanguage(result.source_language || sourceLanguage);

      // Optimistically deduct quota
      if (tier === "free") {
        const estimate = estimateTokens(text, "translation", sourceLanguage);
        deductQuota(estimate.total);
      }

      toast.success("Translation completed.");
    } catch (error) {
      console.error("Translation error:", error);
      toast.error(error instanceof Error ? error.message : "Translation failed");
      setTranslatedText("");
      setDetectedLanguage("");
    } finally {
      setIsProcessing(false);
    }
  };

  const generateContent = useCallback(async (): Promise<void> => {
    if (!contentPrompt.trim()) {
      toast.error("Please enter a prompt to generate content.");
      return;
    }

    // Check quota for free tier
    if (tier === "free") {
      const estimate = estimateTokens(
        contentPrompt,
        "content",
        sourceLanguage,
        contentMaxLength
      );
      if (estimate.total > tokensRemaining) {
        toast.error(
          `Insufficient tokens. Estimated cost: ${estimate.total} tokens. Remaining: ${tokensRemaining}`
        );
        return;
      }
    }

    setIsStreaming(true);
    setGeneratedContent("");

    try {
      const result = await apiClient.generateContent({
        prompt: contentPrompt,
        language: sourceLanguage !== "auto" ? sourceLanguage : undefined,
        style: contentStyle,
        maxLength: contentMaxLength,
      });

      setGeneratedContent(result.generated_content || "");
      setIsStreaming(false);

      // Optimistically deduct quota
      if (tier === "free") {
        const estimate = estimateTokens(contentPrompt, "content", sourceLanguage, contentMaxLength);
        deductQuota(estimate.total);
      }

      toast.success("Content generation completed!");
    } catch (error) {
      console.error("Content generation error:", error);
      toast.error(error instanceof Error ? error.message : "Content generation failed");
      setIsStreaming(false);
    }
  }, [contentPrompt, contentStyle, contentMaxLength, sourceLanguage, tier, tokensRemaining, deductQuota]);

  const stopGeneration = useCallback(() => {
    setIsStreaming(false);
    toast("Generation stopped", { icon: "⏹️" });
  }, []);

  // --------------------------------------------
  // Helper Functions
  // --------------------------------------------

  const applySuggestion = (correction: UiCorrection): void => {
    // Use the API offsets when they still point at the original span; fall back
    // to the first occurrence if the text was edited after checking.
    let start = correction.start;
    if (text.slice(start, correction.end) !== correction.original) {
      start = text.indexOf(correction.original);
      if (start < 0 || correction.original === "") {
        toast.error("Couldn't find that text anymore — please re-check.");
        return;
      }
    }
    const end = start + correction.original.length;
    const delta = correction.suggestion.length - correction.original.length;

    setText(text.slice(0, start) + correction.suggestion + text.slice(end));
    // Remove the applied correction and shift offsets of the ones after it.
    setCorrections((prev) =>
      prev
        .filter((c) => c.id !== correction.id)
        .map((c) => (c.start >= end ? { ...c, start: c.start + delta, end: c.end + delta } : c)),
    );
    toast.success("Correction applied!");
  };

  const applyToneSample = (sample: string): void => {
    setText(sample);
    setToneSamples([]);
    toast.success("Tone variation applied!");
  };

  const handleCopy = (): void => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Text copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = (): void => {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "document.txt";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Document downloaded!");
  };

  const executeFeature = (): void => {
    switch (activeFeature) {
      case "grammar":
        checkGrammar();
        break;
      case "tone":
        adjustTone();
        break;
      case "humanize":
        humanizeText();
        break;
      case "translate":
        translateText();
        break;
      case "generate":
        generateContent();
        break;
    }
  };

  // --------------------------------------------
  // Auth Guard
  // --------------------------------------------

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background">
        <NavBar />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <LoginPrompt onSignIn={signIn} isLoading={isSigningIn} />
        </main>
        <Footer />
      </div>
    );
  }

  // --------------------------------------------
  // Render
  // --------------------------------------------

  return (
    <div className="min-h-screen bg-background">
      <NavBar />

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Text Editor */}
          <div className="lg:col-span-2 space-y-6">
            {/* Text Editor */}
            <div className="bg-surface-elevated border border-border rounded-xl shadow-sm overflow-hidden">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface border-b border-border">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={textAreaStyle.fontSize}
                    onChange={(e) =>
                      setTextAreaStyle((prev) => ({
                        ...prev,
                        fontSize: e.target.value,
                      }))
                    }
                    className="px-3 py-2 text-sm text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  >
                    <option value="0.875rem">Small</option>
                    <option value="1rem">Medium</option>
                    <option value="1.125rem">Large</option>
                  </select>

                  <select
                    value={textAreaStyle.fontFamily}
                    onChange={(e) =>
                      setTextAreaStyle((prev) => ({
                        ...prev,
                        fontFamily: e.target.value,
                      }))
                    }
                    className="px-3 py-2 text-sm text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  >
                    <option value="sans-serif">Sans Serif</option>
                    <option value="serif">Serif</option>
                    <option value="monospace">Monospace</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopy}
                    className="p-2 text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-lg transition-all"
                    title="Copy text"
                  >
                    {copied ? (
                      <Check size={18} className="text-success" />
                    ) : (
                      <Copy size={18} />
                    )}
                  </button>
                  <button
                    onClick={handleDownload}
                    className="p-2 text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-lg transition-all"
                    title="Download"
                    disabled={!text.trim()}
                  >
                    <Download size={18} />
                  </button>
                </div>
              </div>

              {/* Text Area */}
              <div className="p-6">
                <textarea
                  className="w-full p-4 text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-y min-h-64 placeholder:text-foreground-tertiary"
                  placeholder="Start writing or paste your text here..."
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  style={{
                    fontFamily: textAreaStyle.fontFamily,
                    fontSize: textAreaStyle.fontSize,
                  }}
                />

                <div className="mt-4 flex items-center justify-between text-xs text-foreground-tertiary">
                  <span>
                    {text.split(/\s+/).filter(Boolean).length} words •{" "}
                    {text.length} characters
                  </span>
                  {text.length > 0 && (
                    <button
                      onClick={() => setText("")}
                      className="text-foreground-secondary hover:text-error transition-colors"
                    >
                      Clear all
                    </button>
                  )}
                </div>
              </div>

              {/* Action Bar */}
              <div className="px-6 py-4 border-t border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setActiveFeature("grammar")}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeFeature === "grammar"
                          ? "bg-primary text-on-primary shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <FileText size={16} />
                      Grammar
                    </button>
                    <button
                      onClick={() => setActiveFeature("tone")}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeFeature === "tone"
                          ? "bg-primary text-on-primary shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <Wand2 size={16} />
                      Tone
                    </button>
                    <button
                      onClick={() => setActiveFeature("humanize")}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeFeature === "humanize"
                          ? "bg-primary text-on-primary shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <Feather size={16} />
                      Humanize
                      {!isPremium && <Crown size={14} className="text-warning" aria-label="Premium" />}
                    </button>
                    <button
                      onClick={() => setActiveFeature("translate")}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeFeature === "translate"
                          ? "bg-primary text-on-primary shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <Languages size={16} />
                      Translate
                    </button>
                    <button
                      onClick={() => setActiveFeature("generate")}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeFeature === "generate"
                          ? "bg-primary text-on-primary shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <Sparkles size={16} />
                      Generate
                    </button>
                  </div>

                  <button
                    onClick={executeFeature}
                    disabled={isProcessing || isStreaming}
                    className="px-6 py-2.5 bg-primary text-on-primary rounded-lg hover:bg-primary-hover active:bg-primary-active disabled:opacity-50 disabled:cursor-not-allowed transition-all font-medium shadow-sm flex items-center gap-2"
                  >
                    {isProcessing || isStreaming ? (
                      <>
                        <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} />
                        {activeFeature === "generate"
                          ? "Generate"
                          : activeFeature === "humanize"
                          ? "Humanize"
                          : "Analyze"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Quota Indicator */}
            <QuotaIndicator showDetails={true} />
          </div>

          {/* Right Panel - Results */}
          <div className="lg:col-span-1">
            <div className="bg-surface-elevated border border-border rounded-xl shadow-sm overflow-hidden sticky top-24">
              <div className="px-6 py-4 bg-surface border-b border-border">
                <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
                  {activeFeature === "grammar" && (
                    <>
                      <FileText size={20} />
                      Grammar Analysis
                    </>
                  )}
                  {activeFeature === "tone" && (
                    <>
                      <Wand2 size={20} />
                      Tone Variations
                    </>
                  )}
                  {activeFeature === "humanize" && (
                    <>
                      <Feather size={20} />
                      Humanizer
                    </>
                  )}
                  {activeFeature === "translate" && (
                    <>
                      <Languages size={20} />
                      Translation
                    </>
                  )}
                  {activeFeature === "generate" && (
                    <>
                      <Sparkles size={20} />
                      Content Generation
                    </>
                  )}
                </h3>
              </div>

              <div className="p-6 max-h-[calc(100vh-16rem)] overflow-y-auto">
                {isProcessing && (
                  <div className="flex flex-col items-center justify-center py-16">
                    <div className="animate-spin h-10 w-10 border-4 border-primary border-t-transparent rounded-full mb-4"></div>
                    <p className="text-sm text-foreground-secondary">
                      Analyzing your text...
                    </p>
                  </div>
                )}

                {/* -------------------------------- */}
                {/* Grammar Results */}
                {/* -------------------------------- */}
                {!isProcessing && activeFeature === "grammar" && (
                  <>
                    {stats.correctness > 0 && (
                      <div className="grid grid-cols-2 gap-3 mb-6">
                        {Object.entries(stats).map(([key, value]) => (
                          <div
                            key={key}
                            className="bg-background border border-border-subtle rounded-lg p-3"
                          >
                            <div className="text-xs text-foreground-tertiary mb-2 capitalize font-medium">
                              {key}
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 bg-surface rounded-full h-2">
                                <div
                                  className={`h-2 rounded-full transition-all ${
                                    value >= 90
                                      ? "bg-success"
                                      : value >= 70
                                      ? "bg-warning"
                                      : "bg-error"
                                  }`}
                                  style={{ width: `${value}%` }}
                                ></div>
                              </div>
                              <span className="text-sm font-semibold text-foreground tabular-nums">
                                {value}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {corrections.length === 0 && text.length > 0 && (
                      <div className="text-center py-16">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-success-subtle mb-4">
                          <CheckCircle2 size={32} className="text-success" />
                        </div>
                        <p className="font-semibold text-foreground mb-2">
                          Perfect!
                        </p>
                        <p className="text-sm text-foreground-secondary">
                          No issues detected in your text
                        </p>
                      </div>
                    )}

                    {corrections.length === 0 && text.length === 0 && (
                      <div className="text-center py-16">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-subtle mb-4">
                          <FileText size={32} className="text-primary" />
                        </div>
                        <p className="font-medium text-foreground mb-2">
                          Start Writing
                        </p>
                        <p className="text-sm text-foreground-secondary">
                          Enter text to see grammar analysis
                        </p>
                      </div>
                    )}

                    <div className="space-y-3">
                      {corrections.map((correction) => (
                        <CorrectionCard
                          key={correction.id}
                          correction={correction}
                          onApply={() => applySuggestion(correction)}
                          onIgnore={() =>
                            setCorrections((prev) =>
                              prev.filter((c) => c.id !== correction.id)
                            )
                          }
                        />
                      ))}
                    </div>
                  </>
                )}

                {/* -------------------------------- */}
                {/* Tone Results */}
                {/* -------------------------------- */}
                {!isProcessing && activeFeature === "tone" && (
                  <>
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-foreground mb-3">
                        Select Tone Style
                      </label>
                      <ToneSelectorCompact
                        selectedTone={selectedTone}
                        onToneSelect={setSelectedTone}
                      />
                    </div>

                    {toneSamples.length === 0 && text.length === 0 && (
                      <div className="text-center py-16">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-subtle mb-4">
                          <Wand2 size={32} className="text-primary" />
                        </div>
                        <p className="font-medium text-foreground mb-2">
                          Adjust Your Tone
                        </p>
                        <p className="text-sm text-foreground-secondary">
                          Select a tone and analyze your text
                        </p>
                      </div>
                    )}

                    <div className="space-y-3">
                      {toneSamples.map((sample, index) => (
                        <div
                          key={index}
                          className="bg-background border border-border hover:border-border-strong rounded-lg p-4 transition-all"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-semibold text-foreground-tertiary uppercase tracking-wide">
                              Version {index + 1}
                            </span>
                          </div>

                          <p
                            className="text-sm text-foreground mb-4 leading-relaxed"
                            style={{ fontFamily: textAreaStyle.fontFamily }}
                          >
                            {sample}
                          </p>

                          <div className="flex gap-2">
                            <button
                              onClick={() => applyToneSample(sample)}
                              className="flex-1 px-3 py-1.5 text-xs bg-primary text-on-primary rounded-md hover:bg-primary-hover font-medium transition-colors"
                            >
                              Use This
                            </button>
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(sample);
                                toast.success("Copied to clipboard!");
                              }}
                              className="px-3 py-1.5 text-xs bg-surface border border-border text-foreground-secondary rounded-md hover:bg-surface-hover font-medium transition-all"
                            >
                              <Copy size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* -------------------------------- */}
                {/* Humanize Results (Premium) */}
                {/* -------------------------------- */}
                {!isProcessing && activeFeature === "humanize" && !isPremium && (
                  <div className="text-center py-12">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-warning-subtle mb-4">
                      <Crown size={30} className="text-warning" />
                    </div>
                    <p className="font-semibold text-foreground mb-2">A Premium feature</p>
                    <p className="text-sm text-foreground-secondary mb-6">
                      Give your writing a natural, personal voice with the Humanizer.
                    </p>
                    <Link
                      href="/#pricing"
                      className="inline-block px-5 py-2.5 bg-primary text-on-primary rounded-lg hover:bg-primary-hover font-medium text-sm transition-colors"
                    >
                      See Premium plans
                    </Link>
                  </div>
                )}

                {!isProcessing && activeFeature === "humanize" && isPremium && (
                  <>
                    <div className="mb-6">
                      <p className="block text-sm font-medium text-foreground mb-3">Choose a voice</p>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Voice">
                        {HUMANIZE_VOICES.map((voice) => (
                          <button
                            key={voice.value}
                            type="button"
                            role="radio"
                            aria-checked={humanizeVoice === voice.value}
                            onClick={() => setHumanizeVoice(voice.value)}
                            className={`text-left px-3 py-2 rounded-lg border transition-all ${
                              humanizeVoice === voice.value
                                ? "border-primary bg-primary-subtle"
                                : "border-border bg-background hover:border-border-strong"
                            } ${voice.value === "custom" ? "col-span-2" : ""}`}
                          >
                            <span className="block text-sm font-medium text-foreground">{voice.label}</span>
                            <span className="block text-xs text-foreground-tertiary">{voice.description}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {humanizeVoice === "custom" && (
                      <div className="mb-6">
                        <label htmlFor="voice-sample" className="block text-sm font-medium text-foreground mb-2">
                          Your writing sample
                        </label>
                        <textarea
                          id="voice-sample"
                          value={voiceSample}
                          onChange={(e) => setVoiceSample(e.target.value.slice(0, MAX_VOICE_SAMPLE_LENGTH))}
                          placeholder="Paste a few sentences you wrote yourself. The Humanizer copies the style, not the content."
                          className="w-full h-28 px-3 py-2 bg-background border border-border rounded-lg text-sm text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:border-primary resize-none"
                        />
                        <p
                          className={`text-xs mt-1 ${
                            voiceSample.trim().length < MIN_VOICE_SAMPLE_LENGTH
                              ? "text-foreground-tertiary"
                              : "text-success"
                          }`}
                        >
                          {voiceSample.trim().length} / {MAX_VOICE_SAMPLE_LENGTH} characters (at least{" "}
                          {MIN_VOICE_SAMPLE_LENGTH})
                        </p>
                      </div>
                    )}

                    {!humanizedText && (
                      <div className="text-center py-10">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-subtle mb-4">
                          <Feather size={30} className="text-primary" />
                        </div>
                        <p className="font-medium text-foreground mb-2">Make it sound like you</p>
                        <p className="text-sm text-foreground-secondary">
                          Pick a voice and press Humanize
                        </p>
                      </div>
                    )}

                    {humanizedText && (
                      <div className="bg-background border border-border rounded-lg p-4">
                        <span className="block text-xs font-semibold text-foreground-tertiary uppercase tracking-wide mb-3">
                          Humanized text
                        </span>
                        <p
                          className="text-sm text-foreground mb-4 leading-relaxed whitespace-pre-line"
                          style={{ fontFamily: textAreaStyle.fontFamily }}
                        >
                          {humanizedText}
                        </p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setText(humanizedText);
                              setHumanizedText("");
                              toast.success("Rewrite applied!");
                            }}
                            className="flex-1 px-3 py-1.5 text-xs bg-primary text-on-primary rounded-md hover:bg-primary-hover font-medium transition-colors"
                          >
                            Use This
                          </button>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(humanizedText);
                              toast.success("Copied to clipboard!");
                            }}
                            aria-label="Copy rewrite"
                            className="px-3 py-1.5 text-xs bg-surface border border-border text-foreground-secondary rounded-md hover:bg-surface-hover font-medium transition-all"
                          >
                            <Copy size={14} />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* -------------------------------- */}
                {/* Translation Results */}
                {/* -------------------------------- */}
                {!isProcessing && activeFeature === "translate" && (
                  <>
                    <div className="space-y-4 mb-6">
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          From
                        </label>
                        <select
                          value={sourceLanguage}
                          onChange={(e) => setSourceLanguage(e.target.value)}
                          className="w-full px-3 py-2 text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        >
                          {LANGUAGE_OPTIONS.map((lang) => (
                            <option key={lang.value} value={lang.value}>
                              {lang.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          To
                        </label>
                        <select
                          value={targetLanguage}
                          onChange={(e) => setTargetLanguage(e.target.value)}
                          className="w-full px-3 py-2 text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        >
                          {LANGUAGE_OPTIONS
                            .filter((lang) => lang.value !== "auto")
                            .map((lang) => (
                              <option key={lang.value} value={lang.value}>
                                {lang.label}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {!translatedText && text.length === 0 && (
                      <div className="text-center py-16">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary-subtle mb-4">
                          <Languages size={32} className="text-primary" />
                        </div>
                        <p className="font-medium text-foreground mb-2">
                          Start Translating
                        </p>
                        <p className="text-sm text-foreground-secondary">
                          Enter text to translate
                        </p>
                      </div>
                    )}

                    {translatedText && (
                      <div className="space-y-4">
                        {detectedLanguage && (
                          <div className="flex items-center justify-between p-3 bg-info-subtle border border-info/20 rounded-lg">
                            <span className="text-xs font-semibold text-foreground uppercase tracking-wide">
                              {detectedLanguage} → {targetLanguage}
                            </span>
                            <span className="text-xs text-foreground-secondary">
                              Detected
                            </span>
                          </div>
                        )}

                        <div className="p-4 bg-background border border-border rounded-lg">
                          <p
                            className="text-foreground leading-relaxed"
                            style={{
                              fontFamily: textAreaStyle.fontFamily,
                              fontSize: textAreaStyle.fontSize,
                            }}
                          >
                            {translatedText}
                          </p>
                        </div>

                        <div className="flex gap-2">
                          <button
                            onClick={() => setText(translatedText)}
                            className="flex-1 px-4 py-2.5 bg-primary text-on-primary rounded-lg hover:bg-primary-hover font-medium transition-colors"
                          >
                            Use Translation
                          </button>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(translatedText);
                              toast.success("Copied to clipboard!");
                            }}
                            className="px-4 py-2.5 bg-surface border border-border text-foreground-secondary rounded-lg hover:bg-surface-hover font-medium transition-all"
                          >
                            <Copy size={18} />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* -------------------------------- */}
                {/* Content Generation */}
                {/* -------------------------------- */}
                {activeFeature === "generate" && (
                  <>
                    <div className="space-y-4 mb-6">
                      {/* Prompt input */}
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          What should I write?
                        </label>
                        <textarea
                          className="w-full px-3 py-2 text-sm text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-y min-h-20"
                          placeholder="E.g., Write a product description for a smart water bottle..."
                          value={contentPrompt}
                          onChange={(e) => setContentPrompt(e.target.value)}
                        />
                      </div>

                      {/* Style selection */}
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          Writing Style
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {CONTENT_STYLES.map((style) => (
                            <button
                              key={style.value}
                              onClick={() => setContentStyle(style.value)}
                              className={`flex flex-col items-center gap-1 p-2 rounded-lg text-xs transition-all ${
                                contentStyle === style.value
                                  ? "bg-primary text-on-primary"
                                  : "bg-background border border-border text-foreground hover:bg-surface-hover"
                              }`}
                            >
                              <span className="text-sm">{style.icon}</span>
                              <span className="font-medium">{style.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Max length slider */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="block text-sm font-medium text-foreground">
                            Max Length
                          </label>
                          <span className="text-xs text-foreground-secondary">
                            {contentMaxLength} words
                          </span>
                        </div>
                        <input
                          type="range"
                          min="100"
                          max="2000"
                          step="100"
                          value={contentMaxLength}
                          onChange={(e) =>
                            setContentMaxLength(Number(e.target.value))
                          }
                          className="w-full h-2 bg-surface rounded-lg appearance-none cursor-pointer accent-primary"
                        />
                      </div>

                      {/* Language */}
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          Language
                        </label>
                        <select
                          value={sourceLanguage}
                          onChange={(e) => setSourceLanguage(e.target.value)}
                          className="w-full px-3 py-2 text-sm text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        >
                          {LANGUAGE_OPTIONS.map((lang) => (
                            <option key={lang.value} value={lang.value}>
                              {lang.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Generated content display */}
                    <StreamingText
                      text={generatedContent}
                      isStreaming={isStreaming}
                      onCopy={() => {
                        navigator.clipboard.writeText(generatedContent);
                        toast.success("Copied to clipboard!");
                      }}
                      onApply={() => {
                        setText(text + (text ? "\n\n" : "") + generatedContent);
                        setGeneratedContent("");
                        toast.success("Content added to editor!");
                      }}
                      showActions={!isStreaming && generatedContent.length > 0}
                    />

                    {/* Stop button when streaming */}
                    {isStreaming && (
                      <button
                        onClick={stopGeneration}
                        className="w-full mt-4 px-4 py-2 bg-error text-white rounded-lg hover:bg-error-hover font-medium transition-colors flex items-center justify-center gap-2"
                      >
                        <StopCircle size={16} />
                        Stop Generating
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
