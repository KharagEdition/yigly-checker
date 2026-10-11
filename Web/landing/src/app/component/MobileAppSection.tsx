"use client";

// ============================================
// MobileAppSection - iOS / Android app promo with a phone preview
// ============================================

import React from "react";
import { Smartphone } from "lucide-react";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/config";

function StoreButton({ href, top, bottom }: { href: string; top: string; bottom: string }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-3 px-5 py-3 rounded-xl bg-foreground text-background hover:opacity-90 transition-opacity min-w-[190px]"
    >
      <Smartphone size={24} aria-hidden="true" />
      <span className="flex flex-col leading-tight text-left">
        <span className="text-[11px] opacity-80">{top}</span>
        <span className="text-base font-semibold">{bottom}</span>
      </span>
    </a>
  );
}

function PhonePreview() {
  return (
    <div className="relative mx-auto w-[300px]" aria-hidden="true">
      <div className="rounded-[2.5rem] border-[10px] border-foreground bg-surface-elevated shadow-xl overflow-hidden">
        {/* Compose screen */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <span className="text-lg text-foreground-secondary">Compose</span>
          <span className="w-5 h-5 rounded bg-border-strong" />
        </div>
        <div className="px-5 pt-6 pb-24 min-h-[190px]">
          <p className="font-tibetan text-2xl leading-loose text-foreground">
            <span className="bg-error-subtle rounded px-0.5">ང་</span>ཡིག་ཆ་ཞིག་བྲིས་སོང་།
          </p>
        </div>
        {/* Keyboard */}
        <div className="bg-surface border-t border-border px-2 pt-3 pb-4 space-y-2">
          {[10, 9, 7].map((count, row) => (
            <div key={row} className="flex justify-center gap-1.5">
              {Array.from({ length: count }).map((_, i) => (
                <span key={i} className="w-6 h-8 rounded-md bg-surface-elevated border border-border" />
              ))}
            </div>
          ))}
          <div className="flex justify-center">
            <span className="w-40 h-8 rounded-md bg-surface-elevated border border-border" />
          </div>
        </div>
      </div>

      {/* Floating suggestion pill */}
      <div className="absolute -left-2 sm:-left-10 top-[150px] flex items-center gap-3 pl-2 pr-5 py-2 rounded-full bg-surface-elevated border-2 border-primary shadow-lg">
        <span className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
          YC
        </span>
        <span className="flex flex-col leading-tight">
          <span className="text-xs text-foreground-secondary">Check grammar</span>
          <span className="font-tibetan text-xl font-semibold text-primary">ངས་</span>
        </span>
      </div>
    </div>
  );
}

export default function MobileAppSection() {
  return (
    <section id="mobile" className="py-20 md:py-28 bg-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <div>
            <p className="text-sm font-semibold text-primary uppercase tracking-wide mb-4">
              Mobile app
            </p>
            <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-6 tracking-tight">
              Yigly Checker for Mobile
            </h2>
            <p className="text-lg text-foreground-secondary leading-relaxed mb-8 max-w-xl">
              Check your Tibetan as you type in the apps you already use. Fix
              spelling, grammar and tone in seconds, on both iOS and Android.
            </p>
            <div className="flex flex-wrap gap-4">
              <StoreButton href={APP_STORE_URL} top="Download on the" bottom="App Store" />
              <StoreButton href={PLAY_STORE_URL} top="Get it on" bottom="Google Play" />
            </div>
          </div>
          <PhonePreview />
        </div>
      </div>
    </section>
  );
}
