"use client";
import { useState } from "react";
import { FAQ_IDS, faqAnswerKey } from "@/data/faq";
import { useT } from "@/lib/i18n";

// The visible list follows the interface language; the FAQPage JSON-LD (app/page.tsx)
// always uses the English text from data/faq.ts.

/** `windowsLive`: the home page passes the same check its hero uses (answers name Windows only then). */
const FaqSection = ({ windowsLive }: { windowsLive: boolean }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const t = useT();
  const faqs = FAQ_IDS.map((id) => ({
    question: t(`faq.${id}.q`),
    answer: t(faqAnswerKey(id, windowsLive)),
  }));

  const toggleFaq = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <section className="py-20 md:py-28 bg-surface">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
            {t("faq.title")}
          </h2>
          <p className="text-lg text-foreground-secondary leading-relaxed">
            {t("faq.intro")}
          </p>
        </div>

        <div className="space-y-4">
          {faqs.map((faq, index) => (
            <div
              key={index}
              className="bg-surface-elevated border border-border rounded-lg overflow-hidden transition-all hover:border-border-strong"
            >
              <button
                onClick={() => toggleFaq(index)}
                className="w-full px-6 py-5 flex items-center justify-between text-left hover:bg-interactive-hover transition-colors"
                aria-expanded={openIndex === index}
              >
                <h3 className="text-lg font-semibold text-foreground pr-8">
                  {faq.question}
                </h3>
                <svg
                  className={`flex-shrink-0 h-5 w-5 text-foreground-secondary transition-transform ${
                    openIndex === index ? "rotate-180" : ""
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              <div
                className={`transition-all duration-300 ease-in-out ${
                  openIndex === index
                    ? "max-h-96 opacity-100"
                    : "max-h-0 opacity-0 overflow-hidden"
                }`}
              >
                <div className="px-6 pb-5 pt-2">
                  <p className="text-foreground-secondary leading-relaxed">
                    {faq.answer}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12 text-center">
          <p className="text-foreground-secondary mb-4">
            {t("faq.still")}
          </p>
          <a
            href="#contact"
            className="inline-flex items-center text-primary hover:text-primary-hover font-medium transition-colors"
          >
            {t("faq.contactSupport")}
            <svg
              className="ml-2 h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13 7l5 5m0 0l-5 5m5-5H6"
              />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
};

export default FaqSection;
