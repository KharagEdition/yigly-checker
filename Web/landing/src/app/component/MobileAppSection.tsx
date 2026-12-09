"use client";

// ============================================
// MobileAppSection - iOS / Android app promo with a phone preview
// ============================================

import React from "react";
import { Smartphone } from "lucide-react";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/config";
import MobileAssistantDemo from "./MobileAssistantDemo";
import { useT } from "@/lib/i18n";

function StoreButton({ href, top, bottom, cta }: { href: string; top: string; bottom: string; cta: string }) {
  return (
    <a
      href={href}
      data-cta={cta}
      data-cta-location="mobile_section"
      className="inline-flex items-center gap-3 px-5 py-3 rounded-xl bg-foreground text-background hover:opacity-90 transition-opacity min-w-[190px]"
    >
      <Smartphone size={24} aria-hidden="true" />
      <span className="flex flex-col leading-tight text-left">
        <span className="text-(length:--ui-fs-2xs) opacity-80">{top}</span>
        <span className="text-base font-semibold">{bottom}</span>
      </span>
    </a>
  );
}

export default function MobileAppSection() {
  const t = useT();
  return (
    <section id="mobile" className="py-20 md:py-28 bg-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <div>
            <p className="text-sm font-semibold text-primary uppercase tracking-wide mb-4">
              {t("mobile.kicker")}
            </p>
            <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-6 tracking-tight">
              {t("mobile.title")}
            </h2>
            <p className="text-lg text-foreground-secondary leading-relaxed mb-8 max-w-xl">
              {t("mobile.body")}
            </p>
            <div className="flex flex-wrap gap-4">
              <StoreButton href={PLAY_STORE_URL} cta="play_store" top={t("mobile.playStoreTop")} bottom="Google Play" />
              {/* Only a real App Store listing gets a store button (as in the footer and the FAQ). */}
              {APP_STORE_URL.startsWith("http") ? (
                <StoreButton href={APP_STORE_URL} cta="app_store" top={t("mobile.appStoreTop")} bottom="App Store" />
              ) : (
                <span className="inline-flex items-center px-5 py-3 rounded-xl border border-border text-foreground-secondary text-sm">
                  {t("mobile.iosSoon")}
                </span>
              )}
            </div>
          </div>
          <MobileAssistantDemo />
        </div>
      </div>
    </section>
  );
}
