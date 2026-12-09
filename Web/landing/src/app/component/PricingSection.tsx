"use client";

// ============================================
// PricingSection - Plans with a monthly / yearly switch
// ============================================

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useInView } from "react-intersection-observer";
import { useLocale, useT, type Locale, type MessageKey } from "@/lib/i18n";
import { localDigits } from "@/lib/numbers";
import { track, trackPaywallViewed } from "@/lib/analytics";
import { SUPPORT_EMAIL } from "./ContactUs";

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
