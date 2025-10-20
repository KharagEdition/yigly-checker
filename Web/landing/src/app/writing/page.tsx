/* eslint-disable @typescript-eslint/no-explicit-any */
// src/app/writing/page.tsx
"use client";

import { useState, useEffect } from "react";
import {
  Download,
  Copy,
  Check,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";

export default function WritingPage() {
  const [text, setText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [model, setModel] = useState("gemini");
  const [language, setLanguage] = useState("auto");
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [showLanguageDropdown, setShowLanguageDropdown] = useState(false);
  const [textAreaStyle, setTextAreaStyle] = useState({
    height: "24rem", // 96 in tailwind h-96
    fontSize: "1.125rem", // text-lg
    fontFamily: "tibetan",
  });

  // Enhanced Correction Interface
  interface Correction {
    id: number;
    type: string;
    severity: string;
    wordIndex: number;
    original: string;
    suggestion: string;
    explanation: string;
    startPos?: number;
    endPos?: number;
  }

  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [selectedCorrection, setSelectedCorrection] = useState<number | null>(
    null
  );
  const [copied, setCopied] = useState(false);
  const [stats, setStats] = useState({
    correctness: 0,
    clarity: 0,
    engagement: 0,
    delivery: 0,
  });

  // Find word positions in text
  useEffect(() => {
    if (corrections.length > 0) {
      const words = text.split(/\s+/);

      const updatedCorrections = corrections.map((correction) => {
        // Convert 1-indexed to 0-indexed by subtracting 1
        const zeroBasedWordIndex = correction.wordIndex - 1;

        // Find the position of the word with this index
        let startPos = 0;
        for (let i = 0; i < zeroBasedWordIndex; i++) {
          if (i < words.length) {
            startPos += words[i].length + 1; // +1 for the space
          }
        }

        // Set the start and end positions
        const endPos = startPos + words[zeroBasedWordIndex]?.length || 0;

        return {
          ...correction,
          startPos,
          endPos,
        };
      });

      setCorrections(updatedCorrections);
    }
  }, [text, corrections.length]);

  // Advanced Analysis Function
  const fetchGrammarAnalysis = async () => {
    if (!text.trim()) return;

    setIsAnalyzing(true);
    try {
      const response = await fetch(
        "https://yig-chik-gfg2cdb5a3dycvh8.centralindia-01.azurewebsites.net/grammar-check",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text,
            model: model,
            language: language,
            max_chunk_size: 500,
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Grammar checking failed");
      }

      const result = await response.json();

      // Parse the corrections from the API response
      const apiCorrections = result.corrected_text?.corrections || [];

      // Transform API corrections to match our interface
      const formattedCorrections: Correction[] = apiCorrections.map(
        (corr: any, index: number) => ({
          id: index + 1,
          type: corr.reason.toLowerCase().includes("grammar")
            ? "grammar"
            : "spelling",
          severity: corr.reason.toLowerCase().includes("critical")
            ? "high"
            : "medium",
          wordIndex: corr.word_index, // Keep as 1-indexed as it is in the API
          original: corr.incorrect_word,
          suggestion: corr.suggestion[0] || "", // First suggestion
          explanation: corr.reason,
        })
      );

      setCorrections(formattedCorrections);

      // Dynamic stats generation based on corrections
      setStats({
        correctness: Math.max(70, 100 - formattedCorrections.length * 5),
        clarity: Math.max(70, 95 - formattedCorrections.length * 3),
        engagement: Math.max(70, 90 - formattedCorrections.length * 2),
        delivery: Math.max(70, 85 - formattedCorrections.length),
      });
    } catch (error) {
      console.error("Grammar Analysis Error:", error);
      setCorrections([]);

      // Fallback stats on error
      setStats({
        correctness: 75,
        clarity: 80,
        engagement: 85,
        delivery: 90,
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Apply correction to text
  const applySuggestion = (correction: Correction) => {
    if (correction.startPos === undefined || correction.endPos === undefined)
      return;

    const newText =
      text.substring(0, correction.startPos) +
      correction.suggestion +
      text.substring(correction.endPos);

    setText(newText);

    // Remove applied correction
    setCorrections((prev) => prev.filter((c) => c.id !== correction.id));
    setSelectedCorrection(null);
  };

  // Copy text functionality
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Handle text area styling changes
  const handleStyleChange = (property: string, value: string) => {
    setTextAreaStyle((prev) => ({
      ...prev,
      [property]: value,
    }));
  };

  // Create highlighted text view with all corrections
  const renderHighlightedText = () => {
    if (corrections.length === 0) return text;

    // Sort corrections by start position to ensure proper rendering
    const sortedCorrections = [...corrections].sort(
      (a, b) => (a.startPos || 0) - (b.startPos || 0)
    );

    const result = [];
    let lastIndex = 0;

    for (const correction of sortedCorrections) {
      if (correction.startPos === undefined || correction.endPos === undefined)
        continue;

      // Add text before this correction
      if (correction.startPos > lastIndex) {
        result.push(text.substring(lastIndex, correction.startPos));
      }

      // Add the highlighted incorrect word
      const isSelected = selectedCorrection === correction.id;
      result.push(
        <span
          key={correction.id}
          className={`${
            isSelected
              ? "bg-yellow-300"
              : "bg-red-100 border-b-2 border-red-400"
          } cursor-pointer`}
          onClick={() => setSelectedCorrection(correction.id)}
        >
          {text.substring(correction.startPos, correction.endPos)}
        </span>
      );

      lastIndex = correction.endPos;
    }

    // Add any remaining text
    if (lastIndex < text.length) {
      result.push(text.substring(lastIndex));
    }

    return result;
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className="flex justify-between items-center px-4 py-3 border-b border-gray-200">
                <h2 className="text-lg font-medium text-gray-800">
                  Tibetan Text Editor
                </h2>
                <div className="flex space-x-2">
                  <button
                    onClick={handleCopy}
                    className="p-2 text-gray-500 hover:text-gray-700 rounded-md hover:bg-gray-100"
                  >
                    {copied ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                  <button
                    onClick={fetchGrammarAnalysis}
                    className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
                    disabled={isAnalyzing}
                  >
                    {isAnalyzing ? "Analyzing..." : "Check Grammar"}
                  </button>
                  <button className="p-2 text-gray-500 hover:text-gray-700 rounded-md hover:bg-gray-100">
                    <Download size={18} />
                  </button>
                </div>
              </div>

              {/* Model and Language Selection */}
              <div className="px-4 py-2 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-3">
                  {/* Model Dropdown */}
                  <div className="relative">
                    <button
                      className="flex items-center px-3 py-1.5 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50"
                      onClick={() => setShowModelDropdown(!showModelDropdown)}
                    >
                      <span className="mr-1 text-black">Model: {model}</span>
                      <ChevronDown size={16} className="text-gray-500" />
                    </button>

                    {showModelDropdown && (
                      <div className="absolute z-10 mt-1 bg-white border border-gray-200 rounded-md shadow-lg py-1 w-36">
                        {["gemini", "claude", "openai"].map((modelOption) => (
                          <button
                            key={modelOption}
                            className={`block w-full text-left px-4 py-2 text-sm ${
                              model === modelOption
                                ? "bg-blue-50 text-blue-700"
                                : "hover:bg-gray-50 text-gray-700"
                            }`}
                            onClick={() => {
                              setModel(modelOption);
                              setShowModelDropdown(false);
                            }}
                          >
                            {modelOption}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Language Dropdown */}
                  <div className="relative">
                    <button
                      className="flex items-center px-3 py-1.5 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50"
                      onClick={() =>
                        setShowLanguageDropdown(!showLanguageDropdown)
                      }
                    >
                      <span className="mr-1 text-black">
                        Language: {language}
                      </span>
                      <ChevronDown size={16} className="text-gray-500" />
                    </button>

                    {showLanguageDropdown && (
                      <div className="absolute z-10 mt-1 bg-white border border-gray-200 rounded-md shadow-lg py-1 w-36">
                        {["auto", "en", "bo"].map((langOption) => (
                          <button
                            key={langOption}
                            className={`block w-full text-left px-4 py-2 text-sm ${
                              language === langOption
                                ? "bg-blue-50 text-blue-700"
                                : "hover:bg-gray-50 text-gray-700"
                            }`}
                            onClick={() => {
                              setLanguage(langOption);
                              setShowLanguageDropdown(false);
                            }}
                          >
                            {langOption}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Text Area Styling */}
                <div className="flex items-center space-x-3 text-sm">
                  {/* Font Size */}
                  <select
                    className="px-2 py-1 border border-gray-300 rounded-md bg-white text-gray-700"
                    value={textAreaStyle.fontSize}
                    onChange={(e) =>
                      handleStyleChange("fontSize", e.target.value)
                    }
                  >
                    <option value="0.875rem">Small</option>
                    <option value="1.125rem">Medium</option>
                    <option value="1.5rem">Large</option>
                  </select>

                  {/* Font Family */}
                  <select
                    className="px-2 py-1 border border-gray-300 rounded-md bg-white text-gray-700"
                    value={textAreaStyle.fontFamily}
                    onChange={(e) =>
                      handleStyleChange("fontFamily", e.target.value)
                    }
                  >
                    <option value="tibetan">Tibetan</option>
                    <option value="sans-serif">Sans-serif</option>
                    <option value="serif">Serif</option>
                    <option value="monospace">Monospace</option>
                  </select>
                </div>
              </div>

              <div className="p-4">
                {corrections.length > 0 ? (
                  <div
                    className="text-gray-700 w-full p-4 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-h-96 overflow-auto"
                    style={{
                      fontFamily: textAreaStyle.fontFamily,
                      fontSize: textAreaStyle.fontSize,
                      height: textAreaStyle.height,
                    }}
                  >
                    {renderHighlightedText()}
                  </div>
                ) : (
                  <textarea
                    className="text-gray-700 w-full p-4 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y"
                    placeholder="བོད་ཡིག་འདིར་འབྲི་རོགས།"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    style={{
                      fontFamily: textAreaStyle.fontFamily,
                      fontSize: textAreaStyle.fontSize,
                      height: textAreaStyle.height,
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="bg-white rounded-lg shadow-md p-4 mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-medium text-gray-800">
                  Yig Check Analysis
                </h3>
                {isAnalyzing && (
                  <div className="flex items-center text-blue-600">
                    <div className="animate-spin h-4 w-4 border-2 border-blue-600 border-t-transparent rounded-full mr-2"></div>
                    <span className="text-sm">Analyzing...</span>
                  </div>
                )}
              </div>

              {/* Score indicators */}
              <div className="grid grid-cols-2 gap-4 mb-6">
                {Object.entries(stats).map(([key, value], index) => {
                  const metricName = key.charAt(0).toUpperCase() + key.slice(1);
                  const colorClasses = [
                    "bg-green-500",
                    "bg-blue-500",
                    "bg-purple-500",
                    "bg-yellow-500",
                  ];

                  return (
                    <div key={key} className="bg-gray-50 p-3 rounded-md">
                      <div className="text-sm text-gray-500 mb-1">
                        {metricName}
                      </div>
                      <div className="flex items-center">
                        <div className="w-full bg-gray-200 rounded-full h-2 mr-2">
                          <div
                            className={`${colorClasses[index]} h-2 rounded-full`}
                            style={{ width: `${value}%` }}
                          ></div>
                        </div>
                        <span className="text-sm font-medium">{value}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Corrections list */}
              <div>
                <h4 className="text-md font-medium text-gray-800 mb-3">
                  Suggested Improvements
                </h4>

                {corrections.length === 0 &&
                  text.length > 0 &&
                  !isAnalyzing && (
                    <div className="text-center py-6 text-gray-500">
                      No issues detected in your text
                    </div>
                  )}

                {corrections.length === 0 && text.length === 0 && (
                  <div className="text-center py-6 text-gray-500">
                    Start writing to see suggestions
                  </div>
                )}

                <div className="space-y-3">
                  {corrections.map((correction) => (
                    <div
                      key={correction.id}
                      className={`p-3 border rounded-md cursor-pointer transition-colors ${
                        selectedCorrection === correction.id
                          ? "border-blue-500 bg-blue-50"
                          : "border-gray-200 hover:border-gray-300"
                      }`}
                      onClick={() =>
                        setSelectedCorrection(
                          selectedCorrection === correction.id
                            ? null
                            : correction.id
                        )
                      }
                    >
                      <div className="flex items-center mb-2">
                        <AlertTriangle
                          size={16}
                          className={`mr-2 ${
                            correction.severity === "high"
                              ? "text-red-500"
                              : correction.severity === "medium"
                              ? "text-yellow-500"
                              : "text-blue-500"
                          }`}
                        />
                        <span className="text-sm font-medium capitalize text-gray-700">
                          {correction.type} Issue
                        </span>
                      </div>

                      <div className="mb-2">
                        <div className="text-sm text-gray-500 mb-1">
                          Original:
                        </div>
                        <div
                          className="text-gray-800"
                          style={{ fontFamily: textAreaStyle.fontFamily }}
                        >
                          <span className="bg-red-100 px-1 py-0.5 rounded">
                            {correction.original}
                          </span>
                        </div>
                      </div>

                      <div className="mb-2">
                        <div className="text-sm text-gray-500 mb-1">
                          Suggestion:
                        </div>
                        <div
                          className="text-green-600"
                          style={{ fontFamily: textAreaStyle.fontFamily }}
                        >
                          <span className="bg-green-50 px-1 py-0.5 rounded">
                            {correction.suggestion}
                          </span>
                        </div>
                      </div>

                      {selectedCorrection === correction.id && (
                        <div className="mt-3 pt-3 border-t border-gray-200">
                          <div className="text-sm text-gray-500 mb-1">
                            Explanation:
                          </div>
                          <div className="text-gray-700 text-sm">
                            {correction.explanation}
                          </div>
                          <div className="mt-3 flex justify-end space-x-2">
                            <button
                              className="px-3 py-1 text-sm bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCorrections((prev) =>
                                  prev.filter((c) => c.id !== correction.id)
                                );
                                setSelectedCorrection(null);
                              }}
                            >
                              Ignore
                            </button>
                            <button
                              className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
                              onClick={(e) => {
                                e.stopPropagation();
                                applySuggestion(correction);
                              }}
                            >
                              Accept
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
