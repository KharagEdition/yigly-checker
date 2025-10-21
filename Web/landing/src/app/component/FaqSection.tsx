"use client";
import { useState } from "react";

const FaqSection = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs = [
    {
      question: "How accurate is Yigly Checker's grammar checker?",
      answer:
        "Yigly Checker's grammar checking is highly accurate, built on extensive linguistic research and machine learning models trained specifically on Tibetan language texts. Our accuracy rates exceed 95% for common grammatical errors.",
    },
    {
      question: "Which Tibetan dialects does Yigly Checker support?",
      answer:
        "Yigly Checker currently supports Central Tibetan (Ü-Tsang), Amdo Tibetan, and Kham Tibetan dialects. We're constantly expanding our dialect support based on user feedback.",
    },
    {
      question: "Can I use Yigly Checker offline?",
      answer:
        "Premium and Enterprise users can download our desktop application which includes offline functionality for basic grammar and spell checking. Full features require an internet connection.",
    },
    {
      question: "Is there a special discount for students and educators?",
      answer:
        "Yes! We offer a 50% discount for verified students and educators. Contact our support team with your academic credentials to apply for the discount.",
    },
    {
      question: "How does Yigly Checker handle specialized terminology?",
      answer:
        "Premium and Enterprise users can create custom dictionaries to include specialized terminology relevant to their field, such as medical, legal, or technical terms in Tibetan.",
    },
  ];

  const toggleFaq = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <section className="py-20 md:py-28 bg-surface">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
            Frequently Asked Questions
          </h2>
          <p className="text-lg text-foreground-secondary leading-relaxed">
            Have questions? We&apos;ve got answers.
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
            Still have questions?
          </p>
          <a
            href="#contact"
            className="inline-flex items-center text-primary hover:text-primary-hover font-medium transition-colors"
          >
            Contact our support team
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
