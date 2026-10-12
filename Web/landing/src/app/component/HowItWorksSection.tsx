"use client";

// ============================================
// HowItWorksSection - Three steps, then three animated "fix in an app" demos
// ============================================

import React from "react";
import { FileText, Mail, MessageCircle } from "lucide-react";
import AppFixDemo, { type AppFixDemoProps } from "./AppFixDemo";

const STEPS = [
  { title: "Write or paste text", description: "Type in the editor or paste from any document." },
  { title: "Instant analysis", description: "Our AI checks your text in seconds." },
  { title: "Apply corrections", description: "Accept a suggestion with a single click." },
];

interface DemoRow {
  kicker: string;
  title: string;
  description: string;
  demo: AppFixDemoProps;
}

// Tibetan samples need a native speaker's review before launch.
const DEMOS: DemoRow[] = [
  {
    kicker: "Proofreading",
    title: "Fix spelling and grammar",
    description:
      "Missing tsheg, the wrong particle, a misspelled word: Yigly Checker spots them and fixes them in one click.",
    demo: {
      appName: "Document",
      AppIcon: FileText,
      appIconClass: "bg-[#1155cc] text-white",
      tibetan: true,
      before: "བོདཡིག་འདི་ང་བྲིས་པ་ཡིན། ཡི་གེ་འདི་ཞིབ་བཤེར་བྱེད་རོགས།",
      after: [
        { text: "བོད་ཡིག་", changed: true },
        { text: "འདི་" },
        { text: "ངས་", changed: true },
        { text: "བྲིས་པ་ཡིན། ཡི་གེ་འདི་ཞིབ་བཤེར་བྱེད་རོགས།" },
      ],
      suggestionTitle: "Fix grammar and spelling",
    },
  },
  {
    kicker: "Paragraph rewrites",
    title: "Say it clearly",
    description:
      "Turn a long, wordy paragraph into short, direct sentences, in English or Tibetan, without changing what you mean.",
    demo: {
      appName: "Email",
      AppIcon: Mail,
      appIconClass: "bg-[#d93025] text-white",
      before:
        "Things didn't really go the way that we had planned, so it could maybe mean there is some kind of problem with the numbers and we will need to check them again at some point later.",
      after: [
        { text: "Things didn't go as planned, " },
        { text: "which suggests a problem with the numbers. ", changed: true },
        { text: "We should " },
        { text: "check them again later.", changed: true },
      ],
      suggestionTitle: "Improve clarity",
    },
  },
  {
    kicker: "Tone suggestions",
    title: "Get the tone right",
    description:
      "Writing to an elder, a teacher or a client? Switch to the respectful (ཞེ་ས།) register in one click.",
    demo: {
      appName: "Message",
      AppIcon: MessageCircle,
      appIconClass: "bg-[#1e8e3e] text-white",
      tibetan: true,
      before: "ཁྱོད་སང་ཉིན་ཡོང་གི་ཡིན་ནམ།",
      after: [
        { text: "ཁྱེད་རང་", changed: true },
        { text: "སང་ཉིན་" },
        { text: "ཕེབས་ཀྱི་", changed: true },
        { text: "ཡིན་ནམ།" },
      ],
      suggestionTitle: "Make it more respectful",
    },
  },
];

export default function HowItWorksSection() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="text-center mb-12">
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
          How Yigly Checker Works
        </h2>
        <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
          Simple process to perfect your Tibetan writing in minutes.
        </p>
      </div>

      {/* Compact steps */}
      <ol className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-4xl mx-auto mb-20 md:mb-28">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className="flex items-start gap-3 bg-surface-elevated border border-border rounded-xl px-4 py-3"
          >
            <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
              {i + 1}
            </span>
            <span>
              <span className="block text-sm font-semibold text-foreground">{step.title}</span>
              <span className="block text-xs text-foreground-secondary">{step.description}</span>
            </span>
          </li>
        ))}
      </ol>

      {/* Animated demos, alternating sides */}
      <div className="space-y-24 md:space-y-32">
        {DEMOS.map((row, i) => (
          <div key={row.title} className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
            <div className={i % 2 === 1 ? "lg:order-2" : ""}>
              <p className="text-sm font-semibold text-primary uppercase tracking-wide mb-3">
                {row.kicker}
              </p>
              <h3 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight mb-4">
                {row.title}
              </h3>
              <p className="text-lg text-foreground-secondary leading-relaxed max-w-lg">
                {row.description}
              </p>
            </div>
            <div className={i % 2 === 1 ? "lg:order-1" : ""}>
              <AppFixDemo {...row.demo} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
