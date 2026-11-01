"use client";

// ============================================
// PricingSection - Plans with a monthly / yearly switch
// ============================================

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";

type Billing = "monthly" | "yearly";

/** Yearly billing takes this much off the monthly price. */
const YEARLY_DISCOUNT = 0.5;

interface Plan {
  name: string;
  description: string;
  /** USD per month on monthly billing; null = custom quote. */
  monthlyPrice: number | null;
  tokens: string;
  pages?: string;
  features: string[];
  featured?: boolean;
}

const PLANS: Plan[] = [
  {
    name: "Free",
    description: "Basic grammar and spelling check for casual users.",
    monthlyPrice: 0,
    tokens: "5,000 tokens per day",
    features: [
      "Basic Grammar Checking",
      "Standard Spell Check",
      "5 Documents Per Day",
      "1,000 Words Per Check",
      "Web Access Only",
    ],
  },
  {
    name: "Starter",
    description: "Everyday checking for students and regular writers.",
    monthlyPrice: 2,
    tokens: "2 million tokens per month",
    pages: "≈ 3,000 A4 pages",
    features: [
      "Advanced Grammar Checking",
      "Complete Spell Check",
      "Tone Suggestions",
      "Paragraph Rewrites",
      "Web & Mobile Access",
    ],
  },
  {
    name: "Premium",
    description: "Advanced features for serious writers and students.",
    monthlyPrice: 5,
    tokens: "10 million tokens per month",
    pages: "≈ 15,000 A4 pages",
    featured: true,
    features: [
      "Advanced Grammar Checking",
      "Complete Spell Check",
      "Unlimited Documents",
      "10,000 Words Per Check",
      "Humanizer Agent",
      "Style Enhancement",
      "All Dialects Support",
      "Web & Mobile Access",
      "Priority Support",
    ],
  },
  {
    name: "Enterprise",
    description: "Custom solutions for organizations and schools.",
    monthlyPrice: null,
    tokens: "Custom token limits",
    features: [
      "Everything in Premium",
      "Custom Dictionary",
      "API Access",
      "Team Management",
      "Advanced Analytics",
      "Dedicated Support",
      "Custom Deployment",
    ],
  },
];

function formatUsd(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

function PriceBlock({ plan, billing }: { plan: Plan; billing: Billing }) {
  if (plan.monthlyPrice === null) {
    return <span className="text-3xl font-bold text-foreground">Custom</span>;
  }
  if (plan.monthlyPrice === 0) {
    return <span className="text-4xl font-bold text-foreground">$0</span>;
  }

  const perMonth =
    billing === "yearly" ? plan.monthlyPrice * (1 - YEARLY_DISCOUNT) : plan.monthlyPrice;

  return (
    <div>
      <div className="flex items-baseline gap-2">
        {billing === "yearly" && (
          <span className="text-xl text-foreground-tertiary line-through">
            {formatUsd(plan.monthlyPrice)}
          </span>
        )}
        <span className="text-4xl font-bold text-foreground">{formatUsd(perMonth)}</span>
        <span className="text-foreground-secondary">/month</span>
      </div>
      <p className="text-xs text-foreground-tertiary mt-1">
        {billing === "yearly" ? `Billed ${formatUsd(perMonth * 12)} yearly` : "Billed monthly"}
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="text-center mb-10">
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
          Choose Your Plan
        </h2>
        <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
          Flexible pricing for individuals, educators, and organizations.
        </p>
      </div>

      {/* Billing switch */}
      <div className="flex justify-center mb-12">
        <div
          role="group"
          aria-label="Billing period"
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
              {option === "monthly" ? "Monthly" : "Yearly"}
              {option === "yearly" && (
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                    billing === "yearly" ? "bg-on-primary/15" : "bg-success-subtle text-success"
                  }`}
                >
                  Save 50%
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {PLANS.map((plan) => (
          <motion.div
            key={plan.name}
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
                POPULAR
              </div>
            )}
            <div className="p-7 border-b border-border">
              <h3 className="text-2xl font-bold text-foreground mb-3">{plan.name}</h3>
              <div className="min-h-[68px] mb-3">
                <PriceBlock plan={plan} billing={billing} />
              </div>
              <p className="text-foreground-secondary text-sm leading-relaxed">
                {plan.description}
              </p>
            </div>
            <div className="p-7 flex flex-col flex-grow">
              <div className="mb-6 rounded-lg bg-primary-subtle px-4 py-3">
                <p className="text-sm font-semibold text-foreground">{plan.tokens}</p>
                {plan.pages && (
                  <p className="text-xs text-foreground-secondary mt-0.5">{plan.pages}</p>
                )}
              </div>
              <ul className="space-y-3 mb-8 flex-grow">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start">
                    <CheckIcon />
                    <span className="text-foreground-secondary text-sm">{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={plan.monthlyPrice === null ? "#contact" : "/writing"}
                className={`block w-full py-3 px-4 rounded-lg text-center font-medium transition-all ${
                  plan.featured
                    ? "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active shadow-sm"
                    : "bg-surface border border-border text-foreground hover:bg-surface-hover hover:border-border-strong"
                }`}
              >
                {plan.monthlyPrice === null ? "Contact Sales" : "Get Started"}
              </Link>
            </div>
          </motion.div>
        ))}
      </div>

      <p className="text-center text-xs text-foreground-tertiary mt-8 max-w-2xl mx-auto">
        1 million tokens is roughly 1,500 A4 pages of single-spaced English text. Tibetan
        text uses about twice as many tokens per page.
      </p>
    </div>
  );
}
