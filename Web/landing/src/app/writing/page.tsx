"use client";
import { useState, useEffect } from "react";
import {
  Download,
  Copy,
  Check,
  AlertTriangle,
  Wand2,
  Languages,
  FileText,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";

// Type Definitions
interface Correction {
  id: number;
  type: string;
  severity: string;
  wordIndex: number;
  original: string;
  suggestion: string;
  explanation: string;
}

interface ApiCorrection {
  word_index: number;
  incorrect_word: string;
  suggestion: string[];
  reason: string;
}

interface Stats {
  correctness: number;
  clarity: number;
  engagement: number;
  delivery: number;
}

interface TextAreaStyle {
  fontSize: string;
  fontFamily: string;
}

interface ModelVersion {
  value: string;
  label: string;
}

interface ModelVersions {
  openai: ModelVersion[];
  gemini: ModelVersion[];
  claude: ModelVersion[];
}

interface LanguageOption {
  value: string;
  label: string;
}

interface ToneOption {
  value: string;
  label: string;
  icon: string;
}

type ModelProvider = "openai" | "gemini" | "claude";
type ActiveFeature = "grammar" | "tone" | "translate";

export default function WritingPage() {
  const [text, setText] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [activeFeature, setActiveFeature] = useState<ActiveFeature>("grammar");
  const [copied, setCopied] = useState<boolean>(false);

  // Model Configuration
  const [selectedProvider, setSelectedProvider] =
    useState<ModelProvider>("claude");
  const [selectedVersion, setSelectedVersion] = useState<string>(
    "claude-sonnet-4-5-20250929"
  );
  const [sourceLanguage, setSourceLanguage] = useState<string>("auto");

  // Grammar State
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [stats, setStats] = useState<Stats>({
    correctness: 0,
    clarity: 0,
    engagement: 0,
    delivery: 0,
  });

  // Tone State
  const [selectedTone, setSelectedTone] = useState<string>("formal");
  const [toneSamples, setToneSamples] = useState<string[]>([]);
  const [selectedToneSample, setSelectedToneSample] = useState<number | null>(
    null
  );

  // Translation State
  const [targetLanguage, setTargetLanguage] = useState<string>("spanish");
  const [translatedText, setTranslatedText] = useState<string>("");
  const [detectedLanguage, setDetectedLanguage] = useState<string>("");

  // Text Area Styling
  const [textAreaStyle, setTextAreaStyle] = useState<TextAreaStyle>({
    fontSize: "1rem",
    fontFamily: "sans-serif",
  });

  // Model Versions Configuration
  const modelVersions: ModelVersions = {
    openai: [
      { value: "gpt-5", label: "GPT-5" },
      { value: "gpt-5-mini", label: "GPT-5 Mini" },
      { value: "gpt-4o", label: "GPT-4o" },
      { value: "gpt-4o-mini", label: "GPT-4o Mini" },
    ],
    gemini: [
      { value: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { value: "gemini-2.0-flash-exp", label: "Gemini 2.0 Flash" },
      { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro" },
    ],
    claude: [
      { value: "claude-sonnet-4-5-20250929", label: "Claude 4.5 Sonnet" },
      { value: "claude-opus-4-1-20250805", label: "Claude 4.1 Opus" },
      { value: "claude-sonnet-4-20250522", label: "Claude 4 Sonnet" },
      { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet" },
    ],
  };

  const toneOptions: ToneOption[] = [
    { value: "formal", label: "Formal", icon: "👔" },
    { value: "simple", label: "Simple", icon: "✨" },
    { value: "standard", label: "Standard", icon: "📝" },
    { value: "longer", label: "Longer", icon: "📚" },
    { value: "shorter", label: "Shorter", icon: "⚡" },
    { value: "academic", label: "Academic", icon: "🎓" },
    { value: "funny", label: "Funny", icon: "😄" },
  ];

  const languageOptions: LanguageOption[] = [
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

  // Update model version when provider changes
  useEffect(() => {
    const defaultVersions: Record<ModelProvider, string> = {
      openai: "gpt-5-mini",
      gemini: "gemini-2.5-pro",
      claude: "claude-sonnet-4-5-20250929",
    };
    setSelectedVersion(defaultVersions[selectedProvider]);
  }, [selectedProvider]);

  // Grammar Check Function
  const checkGrammar = async (): Promise<void> => {
    if (!text.trim()) return;

    setIsProcessing(true);
    try {
      const response = await fetch(
        "https://api.yiglychecker.kharagedition.com/grammar/check-short",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text,
            model: selectedProvider,
            model_version: selectedVersion,
            language: sourceLanguage,
            max_chunk_size: 1000,
          }),
        }
      );

      if (!response.ok) throw new Error("Grammar check failed");

      const result = await response.json();
      const apiCorrections: ApiCorrection[] =
        result.corrected_text?.corrections || [];

      const formattedCorrections: Correction[] = apiCorrections.map(
        (corr: ApiCorrection, index: number) => ({
          id: index + 1,
          type: corr.reason.toLowerCase().includes("grammar")
            ? "grammar"
            : "spelling",
          severity: corr.reason.toLowerCase().includes("critical")
            ? "high"
            : "medium",
          wordIndex: corr.word_index,
          original: corr.incorrect_word,
          suggestion: corr.suggestion[0] || "",
          explanation: corr.reason,
        })
      );

      setCorrections(formattedCorrections);
      setStats({
        correctness: Math.max(70, 100 - formattedCorrections.length * 5),
        clarity: Math.max(70, 95 - formattedCorrections.length * 3),
        engagement: Math.max(70, 90 - formattedCorrections.length * 2),
        delivery: Math.max(70, 85 - formattedCorrections.length),
      });
    } catch (error) {
      console.error("Grammar check error:", error);
      setCorrections([]);
      setStats({ correctness: 0, clarity: 0, engagement: 0, delivery: 0 });
    } finally {
      setIsProcessing(false);
    }
  };

  // Tone Adjustment Function
  const adjustTone = async (): Promise<void> => {
    if (!text.trim()) return;

    setIsProcessing(true);
    try {
      const response = await fetch(
        "https://api.yiglychecker.kharagedition.com/grammar/tone",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text,
            tone: selectedTone,
            model: selectedProvider,
            model_version: selectedVersion,
            language: sourceLanguage,
            max_chunk_size: 1000,
          }),
        }
      );

      if (!response.ok) throw new Error("Tone adjustment failed");

      const result = await response.json();
      setToneSamples(result.samples || []);
      setSelectedToneSample(null);
    } catch (error) {
      console.error("Tone adjustment error:", error);
      setToneSamples([]);
    } finally {
      setIsProcessing(false);
    }
  };

  // Translation Function
  const translateText = async (): Promise<void> => {
    if (!text.trim()) return;

    setIsProcessing(true);
    try {
      const response = await fetch(
        "https://api.yiglychecker.kharagedition.com/translation/translate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text,
            target_language: targetLanguage,
            model: selectedProvider,
            model_version: selectedVersion,
            language: sourceLanguage,
            max_chunk_size: 1000,
          }),
        }
      );

      if (!response.ok) throw new Error("Translation failed");

      const result = await response.json();
      setTranslatedText(result.translated_text || "");
      setDetectedLanguage(result.source_language || sourceLanguage);
    } catch (error) {
      console.error("Translation error:", error);
      setTranslatedText("");
      setDetectedLanguage("");
    } finally {
      setIsProcessing(false);
    }
  };

  // Apply Correction
  const applySuggestion = (correction: Correction): void => {
    const words = text.split(/\s+/);
    const zeroBasedIndex = correction.wordIndex - 1;

    if (zeroBasedIndex >= 0 && zeroBasedIndex < words.length) {
      words[zeroBasedIndex] = correction.suggestion;
      setText(words.join(" "));
      setCorrections((prev) => prev.filter((c) => c.id !== correction.id));
    }
  };

  // Apply Tone Sample
  const applyToneSample = (sample: string): void => {
    setText(sample);
    setToneSamples([]);
    setSelectedToneSample(null);
  };

  // Copy Text
  const handleCopy = (): void => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Download Text
  const handleDownload = (): void => {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "document.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  // Execute Feature
  const executeFeature = (): void => {
    if (activeFeature === "grammar") checkGrammar();
    else if (activeFeature === "tone") adjustTone();
    else if (activeFeature === "translate") translateText();
  };

  return (
    <div className="min-h-screen bg-background">
      <NavBar />

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Text Editor */}
          <div className="lg:col-span-2">
            <div className="bg-surface-elevated border border-border rounded-xl shadow-sm overflow-hidden">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface border-b border-border">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedProvider}
                    onChange={(e) =>
                      setSelectedProvider(e.target.value as ModelProvider)
                    }
                    className="px-3 py-2 text-sm text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="gemini">Gemini</option>
                    <option value="claude">Claude</option>
                  </select>

                  <select
                    value={selectedVersion}
                    onChange={(e) => setSelectedVersion(e.target.value)}
                    className="px-3 py-2 text-sm text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                  >
                    {modelVersions[selectedProvider].map((version) => (
                      <option key={version.value} value={version.value}>
                        {version.label}
                      </option>
                    ))}
                  </select>

                  <div className="h-6 w-px bg-border" />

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
                  className="w-full p-4 text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-y min-h-96 placeholder:text-foreground-tertiary"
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
                          ? "bg-primary text-white shadow-sm"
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
                          ? "bg-primary text-white shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <Wand2 size={16} />
                      Tone
                    </button>
                    <button
                      onClick={() => setActiveFeature("translate")}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeFeature === "translate"
                          ? "bg-primary text-white shadow-sm"
                          : "bg-background border border-border text-foreground hover:bg-surface-hover"
                      }`}
                    >
                      <Languages size={16} />
                      Translate
                    </button>
                  </div>

                  <button
                    onClick={executeFeature}
                    disabled={isProcessing || !text.trim()}
                    className="px-6 py-2.5 bg-primary text-white rounded-lg hover:bg-primary-hover active:bg-primary-active disabled:opacity-50 disabled:cursor-not-allowed transition-all font-medium shadow-sm flex items-center gap-2"
                  >
                    {isProcessing ? (
                      <>
                        <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} />
                        Analyze
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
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
                  {activeFeature === "translate" && (
                    <>
                      <Languages size={20} />
                      Translation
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

                {/* Grammar Results */}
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
                        <div
                          key={correction.id}
                          className="bg-background border border-border rounded-lg p-4 hover:border-border-strong transition-all"
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${
                                correction.severity === "high"
                                  ? "bg-error-subtle text-error"
                                  : "bg-warning-subtle text-warning"
                              }`}
                            >
                              <AlertTriangle size={16} />
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-2">
                                <span className="text-xs font-semibold text-foreground uppercase tracking-wide">
                                  {correction.type}
                                </span>
                                <span
                                  className={`text-xs px-2 py-0.5 rounded-full ${
                                    correction.severity === "high"
                                      ? "bg-error-subtle text-error"
                                      : "bg-warning-subtle text-warning"
                                  }`}
                                >
                                  {correction.severity}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 mb-3">
                                <span className="inline-flex items-center px-2 py-1 bg-error-subtle text-error rounded text-sm font-medium">
                                  {correction.original}
                                </span>
                                <span className="text-foreground-tertiary">
                                  →
                                </span>
                                <span className="inline-flex items-center px-2 py-1 bg-success-subtle text-success rounded text-sm font-medium">
                                  {correction.suggestion}
                                </span>
                              </div>

                              <p className="text-xs text-foreground-secondary leading-relaxed mb-3">
                                {correction.explanation}
                              </p>

                              <div className="flex gap-2">
                                <button
                                  onClick={() => applySuggestion(correction)}
                                  className="px-3 py-1.5 text-xs bg-primary text-white rounded-md hover:bg-primary-hover font-medium transition-colors"
                                >
                                  Apply Fix
                                </button>
                                <button
                                  onClick={() =>
                                    setCorrections((prev) =>
                                      prev.filter((c) => c.id !== correction.id)
                                    )
                                  }
                                  className="px-3 py-1.5 text-xs bg-surface border border-border text-foreground-secondary rounded-md hover:bg-surface-hover font-medium transition-all"
                                >
                                  Ignore
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* Tone Results */}
                {!isProcessing && activeFeature === "tone" && (
                  <>
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-foreground mb-3">
                        Select Tone Style
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {toneOptions.map((tone) => (
                          <button
                            key={tone.value}
                            onClick={() => setSelectedTone(tone.value)}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                              selectedTone === tone.value
                                ? "bg-primary text-white shadow-sm"
                                : "bg-background border border-border text-foreground hover:bg-surface-hover"
                            }`}
                          >
                            <span>{tone.icon}</span>
                            {tone.label}
                          </button>
                        ))}
                      </div>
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
                          className={`bg-background border rounded-lg p-4 transition-all ${
                            selectedToneSample === index
                              ? "border-primary ring-2 ring-primary/20"
                              : "border-border hover:border-border-strong"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-semibold text-foreground-tertiary uppercase tracking-wide">
                              Version {index + 1}
                            </span>
                            {selectedToneSample === index && (
                              <Check size={16} className="text-primary" />
                            )}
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
                              className="flex-1 px-3 py-1.5 text-xs bg-primary text-white rounded-md hover:bg-primary-hover font-medium transition-colors"
                            >
                              Use This
                            </button>
                            <button
                              onClick={() =>
                                setSelectedToneSample(
                                  index === selectedToneSample ? null : index
                                )
                              }
                              className="px-3 py-1.5 text-xs bg-surface border border-border text-foreground-secondary rounded-md hover:bg-surface-hover font-medium transition-all"
                            >
                              {selectedToneSample === index
                                ? "Deselect"
                                : "Compare"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* Translation Results */}
                {!isProcessing && activeFeature === "translate" && (
                  <>
                    <div className="space-y-4 mb-6">
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          From <span className="text-error">*</span>
                        </label>
                        <select
                          value={sourceLanguage}
                          onChange={(e) => setSourceLanguage(e.target.value)}
                          className="w-full px-3 py-2 text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        >
                          {languageOptions.map((lang) => (
                            <option key={lang.value} value={lang.value}>
                              {lang.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          To <span className="text-error">*</span>
                        </label>
                        <select
                          value={targetLanguage}
                          onChange={(e) => setTargetLanguage(e.target.value)}
                          className="w-full px-3 py-2 text-foreground bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        >
                          {languageOptions
                            .filter((lang) => lang.value !== "auto")
                            .map((lang) => (
                              <option key={lang.value} value={lang.value}>
                                {lang.label}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {sourceLanguage === "auto" && (
                      <div className="mb-6 p-4 bg-warning-subtle border border-warning/20 rounded-lg">
                        <div className="flex items-start gap-3">
                          <AlertTriangle
                            size={18}
                            className="text-warning flex-shrink-0 mt-0.5"
                          />
                          <p className="text-sm text-foreground leading-relaxed">
                            Please select a specific source language for
                            accurate translation
                          </p>
                        </div>
                      </div>
                    )}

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
                            className="flex-1 px-4 py-2.5 bg-primary text-white rounded-lg hover:bg-primary-hover font-medium transition-colors"
                          >
                            Use Translation
                          </button>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(translatedText);
                              setCopied(true);
                              setTimeout(() => setCopied(false), 2000);
                            }}
                            className="px-4 py-2.5 bg-surface border border-border text-foreground-secondary rounded-lg hover:bg-surface-hover font-medium transition-all"
                          >
                            {copied ? <Check size={18} /> : <Copy size={18} />}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Features Info Section */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-surface-elevated border border-border rounded-xl p-6 hover:border-border-strong transition-all">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary-subtle text-primary mb-4">
              <FileText size={24} />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-2">
              Grammar Check
            </h3>
            <p className="text-sm text-foreground-secondary leading-relaxed">
              AI-powered grammar and spelling corrections with detailed
              explanations for every suggestion.
            </p>
          </div>

          <div className="bg-surface-elevated border border-border rounded-xl p-6 hover:border-border-strong transition-all">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary-subtle text-primary mb-4">
              <Wand2 size={24} />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-2">
              Tone Adjustment
            </h3>
            <p className="text-sm text-foreground-secondary leading-relaxed">
              Transform your writing style to match different tones - from
              formal to casual, academic to friendly.
            </p>
          </div>

          <div className="bg-surface-elevated border border-border rounded-xl p-6 hover:border-border-strong transition-all">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary-subtle text-primary mb-4">
              <Languages size={24} />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-2">
              Translation
            </h3>
            <p className="text-sm text-foreground-secondary leading-relaxed">
              Translate your text between multiple languages with context-aware
              AI for natural results.
            </p>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
