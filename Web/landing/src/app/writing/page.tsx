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
    fontSize: "1.125rem",
    fontFamily: "sans-serif",
  });

  // Model Versions Configuration
  const modelVersions: ModelVersions = {
    openai: [
      { value: "gpt-5", label: "GPT-5" },
      { value: "gpt-5-mini", label: "GPT-5 Mini" },
      { value: "gpt-5-nano", label: "GPT-5 Nano" },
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
      { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku" },
    ],
  };

  const toneOptions: ToneOption[] = [
    { value: "formal", label: "Formal" },
    { value: "simple", label: "Simple" },
    { value: "standard", label: "Standard" },
    { value: "longer", label: "Longer" },
    { value: "shorter", label: "Shorter" },
    { value: "academic", label: "Academic" },
    { value: "funny", label: "Funny" },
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
      setStats({
        correctness: 0,
        clarity: 0,
        engagement: 0,
        delivery: 0,
      });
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

  // Execute Feature
  const executeFeature = (): void => {
    if (activeFeature === "grammar") checkGrammar();
    else if (activeFeature === "tone") adjustTone();
    else if (activeFeature === "translate") translateText();
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar />
      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Text Editor */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200">
              {/* Toolbar */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
                <div className="flex items-center gap-2">
                  <select
                    value={selectedProvider}
                    onChange={(e) =>
                      setSelectedProvider(e.target.value as ModelProvider)
                    }
                    className="px-3 py-1.5 text-sm text-gray-700 bg-white border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="gemini">Gemini</option>
                    <option value="claude">Claude</option>
                  </select>
                  <select
                    value={selectedVersion}
                    onChange={(e) => setSelectedVersion(e.target.value)}
                    className="px-3 py-1.5 text-sm text-gray-700 bg-white border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {modelVersions[selectedProvider].map((version) => (
                      <option key={version.value} value={version.value}>
                        {version.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={textAreaStyle.fontSize}
                    onChange={(e) =>
                      setTextAreaStyle((prev) => ({
                        ...prev,
                        fontSize: e.target.value,
                      }))
                    }
                    className="px-3 py-1.5 text-sm text-gray-700 bg-white border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="0.875rem">Small</option>
                    <option value="1.125rem">Medium</option>
                    <option value="1.5rem">Large</option>
                  </select>
                  <select
                    value={textAreaStyle.fontFamily}
                    onChange={(e) =>
                      setTextAreaStyle((prev) => ({
                        ...prev,
                        fontFamily: e.target.value,
                      }))
                    }
                    className="px-3 py-1.5 text-sm text-gray-700 bg-white border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="sans-serif">Sans-serif</option>
                    <option value="serif">Serif</option>
                    <option value="monospace">Monospace</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopy}
                    className="p-2 text-gray-600 hover:text-gray-900 rounded-md hover:bg-gray-100"
                    title="Copy text"
                  >
                    {copied ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                  <button
                    className="p-2 text-gray-600 hover:text-gray-900 rounded-md hover:bg-gray-100"
                    title="Download"
                  >
                    <Download size={18} />
                  </button>
                </div>
              </div>

              {/* Text Area */}
              <div className="p-4">
                <textarea
                  className="w-full p-4 text-gray-800 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y min-h-96"
                  placeholder="Enter your text here..."
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  style={{
                    fontFamily: textAreaStyle.fontFamily,
                    fontSize: textAreaStyle.fontSize,
                  }}
                />
              </div>

              {/* Action Bar */}
              <div className="px-4 py-3 border-t border-gray-200 bg-gray-50">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex gap-2">
                    <button
                      onClick={() => setActiveFeature("grammar")}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        activeFeature === "grammar"
                          ? "bg-blue-600 text-white"
                          : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      <FileText size={16} />
                      Grammar
                    </button>
                    <button
                      onClick={() => setActiveFeature("tone")}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        activeFeature === "tone"
                          ? "bg-blue-600 text-white"
                          : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      <Wand2 size={16} />
                      Tone
                    </button>
                    <button
                      onClick={() => setActiveFeature("translate")}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        activeFeature === "translate"
                          ? "bg-blue-600 text-white"
                          : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      <Languages size={16} />
                      Translate
                    </button>
                  </div>

                  <button
                    onClick={executeFeature}
                    disabled={isProcessing || !text.trim()}
                    className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors font-medium"
                  >
                    {isProcessing ? "Processing..." : "Process"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel - Results */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                {activeFeature === "grammar" && "Grammar Analysis"}
                {activeFeature === "tone" && "Tone Variations"}
                {activeFeature === "translate" && "Translation"}
              </h3>

              {isProcessing && (
                <div className="flex items-center justify-center py-12">
                  <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full"></div>
                </div>
              )}

              {/* Grammar Results */}
              {!isProcessing && activeFeature === "grammar" && (
                <>
                  {stats.correctness > 0 && (
                    <div className="grid grid-cols-2 gap-3 mb-6">
                      {Object.entries(stats).map(([key, value]) => (
                        <div key={key} className="bg-gray-50 p-3 rounded-lg">
                          <div className="text-xs text-gray-600 mb-1 capitalize font-medium">
                            {key}
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-gray-200 rounded-full h-1.5">
                              <div
                                className="bg-blue-600 h-1.5 rounded-full"
                                style={{ width: `${value}%` }}
                              ></div>
                            </div>
                            <span className="text-sm font-medium text-gray-900">
                              {value}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {corrections.length === 0 && text.length > 0 && (
                    <div className="text-center py-12 text-gray-500">
                      <Check
                        size={48}
                        className="mx-auto mb-3 text-green-500"
                      />
                      <p className="font-medium">No issues detected</p>
                    </div>
                  )}

                  {corrections.length === 0 && text.length === 0 && (
                    <div className="text-center py-12 text-gray-400">
                      <FileText size={48} className="mx-auto mb-3" />
                      <p>Start writing to see analysis</p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {corrections.map((correction) => (
                      <div
                        key={correction.id}
                        className="p-4 border border-gray-200 rounded-lg hover:border-gray-300 transition-colors"
                      >
                        <div className="flex items-start gap-2 mb-2">
                          <AlertTriangle
                            size={16}
                            className={`mt-0.5 ${
                              correction.severity === "high"
                                ? "text-red-500"
                                : "text-yellow-500"
                            }`}
                          />
                          <div className="flex-1">
                            <div className="text-sm font-medium text-gray-900 mb-1 capitalize">
                              {correction.type}
                            </div>
                            <div className="text-sm text-gray-600 mb-2">
                              <span className="bg-red-50 text-red-700 px-2 py-0.5 rounded font-medium">
                                {correction.original}
                              </span>
                              <span className="mx-2">→</span>
                              <span className="bg-green-50 text-green-700 px-2 py-0.5 rounded font-medium">
                                {correction.suggestion}
                              </span>
                            </div>
                            <p className="text-xs text-gray-600 mb-3">
                              {correction.explanation}
                            </p>
                            <div className="flex gap-2">
                              <button
                                onClick={() => applySuggestion(correction)}
                                className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 font-medium"
                              >
                                Apply
                              </button>
                              <button
                                onClick={() =>
                                  setCorrections((prev) =>
                                    prev.filter((c) => c.id !== correction.id)
                                  )
                                }
                                className="px-3 py-1 text-xs bg-gray-100 text-gray-700 rounded hover:bg-gray-200 font-medium"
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
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select Tone
                    </label>
                    <select
                      value={selectedTone}
                      onChange={(e) => setSelectedTone(e.target.value)}
                      className="w-full px-3 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    >
                      {toneOptions.map((tone) => (
                        <option key={tone.value} value={tone.value}>
                          {tone.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {toneSamples.length === 0 && text.length === 0 && (
                    <div className="text-center py-12 text-gray-400">
                      <Wand2 size={48} className="mx-auto mb-3" />
                      <p>Select a tone and process your text</p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {toneSamples.map((sample, index) => (
                      <div
                        key={index}
                        className={`p-4 border rounded-lg transition-colors ${
                          selectedToneSample === index
                            ? "border-blue-500 bg-blue-50"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <span className="text-xs font-medium text-gray-600">
                            Variation {index + 1}
                          </span>
                          {selectedToneSample === index && (
                            <Check size={16} className="text-blue-600" />
                          )}
                        </div>
                        <p
                          className="text-sm text-gray-800 mb-3"
                          style={{ fontFamily: textAreaStyle.fontFamily }}
                        >
                          {sample}
                        </p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => applyToneSample(sample)}
                            className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 font-medium"
                          >
                            Apply
                          </button>
                          <button
                            onClick={() =>
                              setSelectedToneSample(
                                index === selectedToneSample ? null : index
                              )
                            }
                            className="px-3 py-1 text-xs bg-gray-100 text-gray-700 rounded hover:bg-gray-200 font-medium"
                          >
                            {selectedToneSample === index
                              ? "Deselect"
                              : "Select"}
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
                  <div className="space-y-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        From Language <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={sourceLanguage}
                        onChange={(e) => setSourceLanguage(e.target.value)}
                        className="w-full px-3 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        {languageOptions.map((lang) => (
                          <option key={lang.value} value={lang.value}>
                            {lang.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        To Language <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={targetLanguage}
                        onChange={(e) => setTargetLanguage(e.target.value)}
                        className="w-full px-3 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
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
                    <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                      <p className="text-sm text-yellow-800">
                        Please select a specific source language for translation
                      </p>
                    </div>
                  )}

                  {!translatedText && text.length === 0 && (
                    <div className="text-center py-12 text-gray-400">
                      <Languages size={48} className="mx-auto mb-3" />
                      <p>Enter text to translate</p>
                    </div>
                  )}

                  {translatedText && (
                    <div className="space-y-4">
                      {detectedLanguage && (
                        <div className="text-xs text-gray-600 font-medium">
                          {detectedLanguage.toUpperCase()} →{" "}
                          {targetLanguage.toUpperCase()}
                        </div>
                      )}
                      <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                        <p
                          className="text-gray-800"
                          style={{
                            fontFamily: textAreaStyle.fontFamily,
                            fontSize: textAreaStyle.fontSize,
                          }}
                        >
                          {translatedText}
                        </p>
                      </div>
                      <button
                        onClick={() => setText(translatedText)}
                        className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
                      >
                        Use Translation
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
