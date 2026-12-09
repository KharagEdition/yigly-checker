"use client";

// ============================================
// PricingSection - Plans with a monthly / yearly switch.
// With NEXT_PUBLIC_NEW_PLANS_ENABLED=true: the new plans (docs/billing/PAYMENTS-PLAN.md §8) with
// prices for the visitor's country from GET /v1/pricing, a monthly / 3 months / yearly switch and
// sizes in A4 pages; today's plans if the prices can't be loaded.
// ============================================

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useInView } from "react-intersection-observer";
import { useLocale, useT, type Locale, type MessageKey } from "@/lib/i18n";
import { localDigits, localNumber } from "@/lib/numbers";
import { track, trackPaywallViewed } from "@/lib/analytics";
import { SUPPORT_EMAIL } from "./ContactUs";
import { BILLINGS, fetchPricing, formatMoney, newPlansEnabled, type Billing as NewBilling, type Pricing } from "@/lib/new-plans";

type Billing = "monthly" | "yearly";

/** Yearly billing takes this much off the monthly price. */
const YEARLY_DISCOUNT = 0.5;

interface Plan {
  id: "free" | "starter" | "premium" | "enterprise";
  /** USD per month on monthly billing; null = custom quote. */
  monthlyPrice: number | null;
  /** Second line under the words included, if any. */
  sub?: MessageKey;
  features: MessageKey[];
  featured?: boolean;
}

// Name, description and words line come from "pricing.<id>.name|desc|words".
const PLANS: Plan[] = [
  {
    id: "free",
    monthlyPrice: 0,
    sub: "pricing.free.sub",
    features: [
      "pricing.free.f1",
      "pricing.free.f2",
      "pricing.free.f3",
      "pricing.free.f4",
      "pricing.webAndroid",
    ],
  },
  {
    id: "starter",
    monthlyPrice: 2,
    sub: "pricing.starter.sub",
    features: ["pricing.starter.f1", "pricing.starter.f2", "pricing.starter.f3", "pricing.webAndroid"],
  },
  {
    id: "premium",
    monthlyPrice: 5,
    featured: true,
    features: ["pricing.premium.f1", "pricing.premium.f2", "pricing.premium.f3", "pricing.webAndroid"],
  },
  {
    id: "enterprise",
    monthlyPrice: null,
    features: ["pricing.enterprise.f1", "pricing.enterprise.f2", "pricing.enterprise.f3"],
  },
];

/** Free starts in the editor; paid plans are upgraded by email until web checkout exists; Enterprise → contact. */
export function planHref(plan: Pick<Plan, "id" | "monthlyPrice">, t: (key: MessageKey, vars?: Record<string, string>) => string): string {
  if (plan.monthlyPrice === null) return "#contact";
  if (plan.monthlyPrice === 0) return "/writing";
  const subject = t("pricing.upgradeSubject", { plan: t(`pricing.${plan.id}.name` as MessageKey) });
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

function formatUsd(amount: number, locale: Locale): string {
  return localDigits(locale, Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`);
}

function PriceBlock({ plan, billing }: { plan: Plan; billing: Billing }) {
  const { t, locale } = useLocale();
  if (plan.monthlyPrice === null) {
    return <span className="text-3xl font-bold text-foreground">{t("pricing.custom")}</span>;
  }
  if (plan.monthlyPrice === 0) {
    return <span className="text-4xl font-bold text-foreground">{formatUsd(0, locale)}</span>;
  }

  const perMonth =
    billing === "yearly" ? plan.monthlyPrice * (1 - YEARLY_DISCOUNT) : plan.monthlyPrice;

  return (
    <div>
      <div className="flex items-baseline gap-2">
        {billing === "yearly" && (
          <span className="text-xl text-foreground-tertiary line-through">
            {formatUsd(plan.monthlyPrice, locale)}
          </span>
        )}
        <span className="text-4xl font-bold text-foreground">{formatUsd(perMonth, locale)}</span>
        <span className="text-foreground-secondary">{t("pricing.perMonth")}</span>
      </div>
      <p className="text-xs text-foreground-tertiary mt-1">
        {billing === "yearly"
          ? t("pricing.billedYearly", { amount: formatUsd(perMonth * 12, locale) })
          : t("pricing.billedMonthly")}
      </p>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg
      className="h-5 w-5 text-success mr-3 mt-0.5 flex-shrink-0"
      fill="currentColor"
      viewBox="0 0 20 20"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export default function PricingSection() {
  return newPlansEnabled() ? <NewPlansPricing /> : <LegacyPricing />;
}

/** Today's plans, unchanged. */
function LegacyPricing() {
  const [billing, setBilling] = useState<Billing>("monthly");
  const t = useT();
  // The plans count as seen once a third of them is on screen (once per page view).
  const { ref, inView } = useInView({ threshold: 0.3, triggerOnce: true });
  useEffect(() => {
    if (inView) trackPaywallViewed();
  }, [inView]);

  return (
    <div ref={ref} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="text-center mb-10">
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
          {t("pricing.title")}
        </h2>
        <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
          {t("pricing.intro")}
        </p>
      </div>

      {/* Billing switch */}
      <div className="flex justify-center mb-12">
        <div
          role="group"
          aria-label={t("pricing.billingPeriod")}
          className="inline-flex items-center p-1 rounded-full bg-surface-elevated border border-border"
        >
          {(["monthly", "yearly"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={billing === option}
              onClick={() => setBilling(option)}
              className={`px-5 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-2 ${
                billing === option
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-foreground-secondary hover:text-foreground"
              }`}
            >
              {option === "monthly" ? t("pricing.monthly") : t("pricing.yearly")}
              {option === "yearly" && (
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    billing === "yearly" ? "bg-on-primary/15" : "bg-success-subtle text-success"
                  }`}
                >
                  {t("pricing.save")}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {PLANS.map((plan) => (
          <motion.div
            key={plan.id}
            className={`bg-surface-elevated border rounded-xl overflow-hidden transition-all flex flex-col relative ${
              plan.featured
                ? "border-primary shadow-lg"
                : "border-border hover:border-border-strong hover:shadow-md"
            }`}
            whileHover={{ y: plan.featured ? 0 : -4 }}
            transition={{ duration: 0.2 }}
          >
            {plan.featured && (
              <div className="absolute top-0 right-0 bg-primary text-on-primary text-xs font-semibold px-3 py-1 rounded-bl-lg">
                {t("pricing.popular")}
              </div>
            )}
            <div className="p-7 border-b border-border">
              <h3 className="text-2xl font-bold text-foreground mb-3">{t(`pricing.${plan.id}.name`)}</h3>
              <div className="min-h-[68px] mb-3">
                <PriceBlock plan={plan} billing={billing} />
              </div>
              <p className="text-foreground-secondary text-sm leading-relaxed">
                {t(`pricing.${plan.id}.desc`)}
              </p>
            </div>
            <div className="p-7 flex flex-col flex-grow">
              <div className="mb-6 rounded-lg bg-primary-subtle px-4 py-3">
                <p className="text-sm font-semibold text-foreground">{t(`pricing.${plan.id}.words`)}</p>
                {plan.sub && (
                  <p className="text-xs text-foreground-secondary mt-0.5">{t(plan.sub)}</p>
                )}
              </div>
              <ul className="space-y-3 mb-8 flex-grow">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start">
                    <CheckIcon />
                    <span className="text-foreground-secondary text-sm">{t(feature)}</span>
                  </li>
                ))}
              </ul>
              {/* There is no web checkout yet: paid plans say how to upgrade (email) instead of
                  sending people to the editor, whose "See plans" sends them back here. */}
              <Link
                href={planHref(plan, t)}
                onClick={() => track("plan_selected", { plan: plan.id, period: billing })}
                className={`block w-full py-3 px-4 rounded-lg text-center font-medium transition-all ${
                  plan.featured
                    ? "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active shadow-sm"
                    : "bg-surface border border-border text-foreground hover:bg-surface-hover hover:border-border-strong"
                }`}
              >
                {plan.monthlyPrice === null ? t("pricing.contactSales") : plan.monthlyPrice === 0 ? t("pricing.getStarted") : t("pricing.upgrade")}
              </Link>
            </div>
          </motion.div>
        ))}
      </div>

      <p className="text-center text-sm text-foreground-secondary mt-8 max-w-2xl mx-auto" role="note">
        {t("pricing.checkoutSoon")}
      </p>
      <p className="text-center text-xs text-foreground-tertiary mt-3 max-w-2xl mx-auto">
        {t("pricing.footnote")}
      </p>
    </div>
  );
}

// ─── New plans (behind NEXT_PUBLIC_NEW_PLANS_ENABLED) ─────────────────────────────

type NewPlanId = "free" | "starter" | "premium" | "enterprise";

const NEW_PLANS: Array<{ id: NewPlanId; features: MessageKey[]; featured?: boolean }> = [
  { id: "free", features: ["pricing.free.f1", "pricing.new.aiTools", "pricing.new.rulesFree", "pricing.free.f4", "pricing.webAndroid"] },
  { id: "starter", features: ["pricing.starter.f1", "pricing.starter.f2", "pricing.new.starter.mix", "pricing.webAndroid"] },
  { id: "premium", featured: true, features: ["pricing.premium.f1", "pricing.premium.f2", "pricing.premium.f3", "pricing.webAndroid"] },
  { id: "enterprise", features: ["pricing.enterprise.f1", "pricing.enterprise.f2", "pricing.enterprise.f3"] },
];

const BILLING_LABEL: Record<NewBilling, MessageKey> = {
  monthly: "pricing.monthly",
  quarterly: "pricing.new.quarterly",
  yearly: "pricing.yearly",
};

const BILLED: Record<NewBilling, MessageKey> = {
  monthly: "pricing.billedMonthly",
  quarterly: "pricing.new.billedQuarterly",
  yearly: "pricing.new.billedYearly",
};

/** What a plan holds, in English words, Tibetan syllables and A4 pages. */
function sizeLines(id: NewPlanId, p: Pricing, t: ReturnType<typeof useLocale>["t"], locale: Locale): [string, string] | null {
  const n = (v: number) => localNumber(locale, v);
  const s = p.sizes;
  if (id === "free") {
    return [
      t("pricing.new.free.words", { en: n(s.free.englishWords), enPages: n(s.free.a4Pages.english) }),
      t("pricing.new.free.sub", { bo: n(s.free.tibetanSyllables), boPages: n(s.free.a4Pages.tibetan) }),
    ];
  }
  if (id === "starter") {
    return [
      t("pricing.new.starter.words", { en: n(s.starter.englishWords), enPages: n(s.starter.a4Pages.english) }),
      t("pricing.new.starter.sub", { bo: n(s.starter.tibetanSyllables), boPages: n(s.starter.a4Pages.tibetan), enDay: n(s.starter.perDay.englishWords) }),
    ];
  }
  if (id === "premium") {
    return [
      t("pricing.new.premium.words", { en: n(s.premium.englishWordsPerDay), enPages: n(s.premium.a4Pages.englishPerDay) }),
      t("pricing.new.premium.sub", { bo: n(s.premium.tibetanSyllablesPerMonth), boPages: n(s.premium.a4Pages.tibetanPerMonth) }),
    ];
  }
  return null;
}

function NewPriceBlock({ id, pricing, billing }: { id: NewPlanId; pricing: Pricing; billing: NewBilling }) {
  const { t, locale } = useLocale();
  const money = (minor: number) => formatMoney(minor, pricing.currency, pricing.minorUnit, locale);
  if (id === "enterprise") return <span className="text-3xl font-bold text-foreground">{t("pricing.custom")}</span>;
  if (id === "free") return <span className="text-4xl font-bold text-foreground">{money(0)}</span>;
  const prices = pricing.plans[id];
  const price = prices[billing];
  return (
    <div>
      <div className="flex items-baseline gap-2">
        {billing !== "monthly" && (
          <span className="text-xl text-foreground-tertiary line-through">{money(prices.monthly.perMonth)}</span>
        )}
        <span className="text-4xl font-bold text-foreground" data-testid={`price-${id}`}>
          {money(price.perMonth)}
        </span>
        <span className="text-foreground-secondary">{t("pricing.perMonth")}</span>
      </div>
      <p className="text-xs text-foreground-tertiary mt-1">
        {t(BILLED[billing], { amount: money(price.total) })} · {t("pricing.new.tax")}
      </p>
    </div>
  );
}

function NewPlansPricing() {
  const [billing, setBilling] = useState<NewBilling>("monthly");
  // undefined = loading; null = could not load (today's plans are shown instead).
  const [pricing, setPricing] = useState<Pricing | null | undefined>(undefined);
  const { t, locale } = useLocale();
  const { ref, inView } = useInView({ threshold: 0.3, triggerOnce: true });
  useEffect(() => {
    if (inView) trackPaywallViewed();
  }, [inView]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchPricing(ctrl.signal).then((p) => {
      if (!ctrl.signal.aborted) setPricing(p);
    });
    return () => ctrl.abort();
  }, []);

  if (pricing === null) return <LegacyPricing />;

  return (
    <div ref={ref} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" data-testid="new-plans">
      <div className="text-center mb-10">
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">{t("pricing.title")}</h2>
        <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">{t("pricing.intro")}</p>
      </div>

      <div className="flex justify-center mb-12">
        <div
          role="group"
          aria-label={t("pricing.billingPeriod")}
          className="inline-flex flex-wrap justify-center items-center p-1 rounded-full bg-surface-elevated border border-border"
        >
          {BILLINGS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={billing === option}
              onClick={() => setBilling(option)}
              className={`px-5 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-2 ${
                billing === option ? "bg-primary text-on-primary shadow-sm" : "text-foreground-secondary hover:text-foreground"
              }`}
            >
              {t(BILLING_LABEL[option])}
              {option !== "monthly" && (
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    billing === option ? "bg-on-primary/15" : "bg-success-subtle text-success"
                  }`}
                >
                  {t(option === "quarterly" ? "pricing.new.saveQuarterly" : "pricing.save")}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6" aria-busy={pricing === undefined}>
        {NEW_PLANS.map((plan) => {
          const lines = pricing ? sizeLines(plan.id, pricing, t, locale) : null;
          const legacy = { id: plan.id, monthlyPrice: plan.id === "enterprise" ? null : plan.id === "free" ? 0 : 1 };
          return (
            <div
              key={plan.id}
              className={`bg-surface-elevated border rounded-xl overflow-hidden flex flex-col relative ${
                plan.featured ? "border-primary shadow-lg" : "border-border"
              }`}
            >
              {plan.featured && (
                <div className="absolute top-0 right-0 bg-primary text-on-primary text-xs font-semibold px-3 py-1 rounded-bl-lg">
                  {t("pricing.popular")}
                </div>
              )}
              <div className="p-7 border-b border-border">
                <h3 className="text-2xl font-bold text-foreground mb-3">{t(`pricing.${plan.id}.name` as MessageKey)}</h3>
                <div className="min-h-[68px] mb-3">
                  {pricing ? (
                    <NewPriceBlock id={plan.id} pricing={pricing} billing={billing} />
                  ) : (
                    <span className="inline-block h-10 w-24 rounded bg-surface animate-pulse" aria-hidden="true" />
                  )}
                </div>
                <p className="text-foreground-secondary text-sm leading-relaxed">{t(`pricing.${plan.id}.desc` as MessageKey)}</p>
              </div>
              <div className="p-7 flex flex-col flex-grow">
                <div className="mb-6 rounded-lg bg-primary-subtle px-4 py-3 min-h-[64px]">
                  <p className="text-sm font-semibold text-foreground">{lines ? lines[0] : t(`pricing.${plan.id}.words` as MessageKey)}</p>
                  {lines && <p className="text-xs text-foreground-secondary mt-0.5">{lines[1]}</p>}
                </div>
                <ul className="space-y-3 mb-8 flex-grow">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start">
                      <CheckIcon />
                      <span className="text-foreground-secondary text-sm">{t(feature)}</span>
                    </li>
                  ))}
                </ul>
                {/* No web checkout yet: paid plans are upgraded by email, as on today's page. */}
                <Link
                  href={planHref(legacy, t)}
                  onClick={() => track("plan_selected", { plan: plan.id, period: billing })}
                  className={`block w-full py-3 px-4 rounded-lg text-center font-medium transition-all ${
                    plan.featured
                      ? "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active shadow-sm"
                      : "bg-surface border border-border text-foreground hover:bg-surface-hover hover:border-border-strong"
                  }`}
                >
                  {plan.id === "enterprise" ? t("pricing.contactSales") : plan.id === "free" ? t("pricing.getStarted") : t("pricing.upgrade")}
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-center text-sm text-foreground-secondary mt-8 max-w-2xl mx-auto" role="note">
        {t("pricing.checkoutSoon")}
      </p>
      <p className="text-center text-xs text-foreground-tertiary mt-3 max-w-2xl mx-auto">{t("pricing.new.footnote")}</p>
    </div>
  );
}
