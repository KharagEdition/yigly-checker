"use client";

// ============================================
// FeatureShowcase - The four core features, each with a small product preview
//
// `show` picks the cards: "check" is the proofreading card (grammar and spelling, never labelled
// Beta), "ai" is the AI tools (rewrite, tone, humanizer: Beta). The home page shows each group in
// its own section, so the proofreading card never sits under the AI section's Beta heading.
// ============================================

import React from "react";
import { motion } from "framer-motion";
import { useT } from "@/lib/i18n";

type T = ReturnType<typeof useT>;

function PreviewPanel({ tint, children }: { tint: string; children: React.ReactNode }) {
  return (
    <div
      className="h-56 flex items-center justify-center p-6"
      style={{ background: `var(${tint})` }}
      aria-hidden="true"
    >
      <div className="w-full max-w-sm bg-surface-elevated border border-border rounded-xl shadow-md p-4">
        {children}
      </div>
    </div>
  );
}

function ActionRow({ primary, dismiss }: { primary: string; dismiss: string }) {
  return (
    <div className="flex items-center gap-3 mt-3">
      <span className="px-3 py-1 rounded-md bg-primary text-on-primary text-xs font-semibold">
        {primary}
      </span>
      <span className="text-xs text-foreground-secondary">{dismiss}</span>
    </div>
  );
}

const features = (t: T) => [
  {
    id: "rewrite",
    title: t("feature.rewrite.title"),
    description: t("feature.rewrite.desc"),
    tint: "--tint-teal",
    preview: (
      <>
        <div className="flex gap-4 text-xs mb-3">
          <span className="text-foreground-tertiary">{t("feature.rewrite.improve")}</span>
          <span className="font-semibold text-foreground">{t("feature.rewrite.rephrase")}</span>
          <span className="text-foreground-tertiary">{t("feature.rewrite.shorten")}</span>
        </div>
        <div className="border-l-2 border-primary pl-3">
          <p className="text-xs font-medium text-primary mb-1">{t("feature.rewrite.clearer")}</p>
          <p className="font-tibetan text-lg text-foreground leading-relaxed">
            བོད་ཡིག་འདི་ངས་བྲིས་པ་ཡིན།
          </p>
          <span className="inline-block mt-2 px-3 py-1 rounded-md bg-primary text-on-primary text-xs font-semibold">
            {t("feature.rewrite.insert")}
          </span>
        </div>
      </>
    ),
  },
  {
    id: "tone",
    title: t("feature.tone.title"),
    description: t("feature.tone.desc"),
    tint: "--tint-violet",
    preview: (
      <>
        <p className="text-xs text-foreground-tertiary mb-2">{t("feature.tone.label")}</p>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm font-semibold text-foreground">{t("feature.tone.formal")}</span>
          <span className="h-0.5 w-8 bg-primary rounded" />
        </div>
        <p className="font-tibetan text-lg leading-relaxed text-foreground">
          <span className="text-primary font-semibold">ཁྱེད་རང་</span>
          ལ་ཡི་གེ་འདི་ཕུལ་ཆོག
        </p>
        <ActionRow primary={t("feature.accept")} dismiss={t("feature.dismiss")} />
      </>
    ),
  },
  {
    id: "proof",
    title: t("feature.proof.title"),
    description: t("feature.proof.desc"),
    tint: "--tint-lime",
    preview: (
      <>
        <p className="text-sm font-semibold text-foreground mb-2">{t("feature.proof.label")}</p>
        <p className="font-tibetan text-lg leading-relaxed text-foreground">
          བོད་ཡིག་འདི་
          <span className="bg-success-subtle text-success font-semibold rounded px-0.5">ངས་</span>
          བྲིས་པ་ཡིན།
        </p>
        <ActionRow primary={t("feature.accept")} dismiss={t("feature.dismiss")} />
      </>
    ),
  },
  {
    id: "humanizer",
    title: t("feature.humanizer.title"),
    description: t("feature.humanizer.desc"),
    tint: "--tint-rose",
    badge: t("plan.premium"),
    preview: (
      <>
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-semibold text-foreground">{t("feature.humanizer.label")}</p>
          <span className="text-xs text-primary font-medium">{t("feature.humanizer.create")}</span>
        </div>
        <p className="text-xs text-foreground-tertiary mb-2">{t("feature.humanizer.choose")}</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            [t("feature.voice.natural"), t("feature.voice.natural.traits")],
            [t("feature.voice.scholar"), t("feature.voice.scholar.traits")],
            [t("feature.voice.storyteller"), t("feature.voice.storyteller.traits")],
            [t("feature.voice.concise"), t("feature.voice.concise.traits")],
          ].map(([name, traits]) => (
            <div key={name} className="border border-border rounded-lg px-2.5 py-1.5">
              <p className="text-xs font-medium text-foreground">{name}</p>
              <p className="text-(length:--ui-fs-3xs) text-foreground-tertiary">{traits}</p>
            </div>
          ))}
        </div>
      </>
    ),
  },
];

/** The grammar and spelling card. Every other card is an AI tool (Beta). */
export const CHECK_FEATURE_ID = "proof";

export default function FeatureShowcase({ show = "all" }: { show?: "all" | "check" | "ai" }) {
  const t = useT();
  const cards = features(t).filter((f) => show === "all" || (f.id === CHECK_FEATURE_ID) === (show === "check"));
  return (
    <div
      className={
        cards.length === 1
          ? "max-w-2xl mx-auto"
          : `grid grid-cols-1 gap-6 ${cards.length === 3 ? "md:grid-cols-2 lg:grid-cols-3" : "md:grid-cols-2"}`
      }
    >
      {cards.map((feature) => (
        <motion.div
          key={feature.id}
          data-feature={feature.id}
          className="bg-surface-elevated border border-border rounded-2xl overflow-hidden hover:shadow-lg transition-shadow"
          whileHover={{ y: -4 }}
          transition={{ duration: 0.2 }}
        >
          <PreviewPanel tint={feature.tint}>{feature.preview}</PreviewPanel>
          <div className="p-6 md:p-8">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-xl md:text-2xl font-bold text-foreground tracking-tight">
                {feature.title}
              </h3>
              {feature.badge && (
                <span className="px-2 py-0.5 rounded-full bg-primary-subtle text-primary text-xs font-semibold">
                  {feature.badge}
                </span>
              )}
            </div>
            <p className="text-foreground-secondary text-base leading-relaxed">
              {feature.description}
            </p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}
