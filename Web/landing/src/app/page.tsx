"use client";
import { useEffect, useState } from "react";
import Head from "next/head";
import { motion, useAnimation } from "framer-motion";
import { useInView } from "react-intersection-observer";
import Footer from "./component/Footer";
import ContactUs from "./component/ContactUs";
import TryDemo from "./component/TryDemo";
import FaqSection from "./component/FaqSection";
import Testimonial from "./component/Testimonial";
import NavBar from "./component/NavBar";
import Link from "next/link";

export default function Home() {
  // Nav menu state was moved into NavBar component

  const fadeInUp = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, ease: "easeOut" },
    },
  };

  const heroControls = useAnimation();
  const [heroRef, heroInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  const featuresControls = useAnimation();
  const [featuresRef, featuresInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  const howItWorksControls = useAnimation();
  const [howItWorksRef, howItWorksInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  const pricingControls = useAnimation();
  const [pricingRef, pricingInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  useEffect(() => {
    if (heroInView) heroControls.start("visible");
    if (featuresInView) featuresControls.start("visible");
    if (howItWorksInView) howItWorksControls.start("visible");
    if (pricingInView) pricingControls.start("visible");
  }, [
    heroInView,
    featuresInView,
    howItWorksInView,
    pricingInView,
    heroControls,
    featuresControls,
    howItWorksControls,
    pricingControls,
  ]);

  const [displayText, setDisplayText] = useState("");
  const fullText = "འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན།";
  const [correctedText, setCorrectedText] = useState("");
  const correctedFullText =
    "འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན།";

  useEffect(() => {
    if (displayText.length < fullText.length) {
      const timeoutId = setTimeout(() => {
        setDisplayText(fullText.slice(0, displayText.length + 1));
      }, 100);
      return () => clearTimeout(timeoutId);
    } else {
      setTimeout(() => {
        let index = 0;
        const interval = setInterval(() => {
          if (index <= correctedFullText.length) {
            setCorrectedText(correctedFullText.slice(0, index));
            index++;
          } else {
            clearInterval(interval);
          }
        }, 100);
      }, 800);
    }
  }, [displayText]);

  return (
    <div className="min-h-screen bg-background">
      <Head>
        <title>Yigly Checker - Professional Tibetan Grammar Checker</title>
        <meta
          name="description"
          content="Professional Tibetan grammar checker powered by AI."
        />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      {/* Navigation */}
      <NavBar />

      {/* Hero Section */}
      <motion.section
        ref={heroRef}
        animate={heroControls}
        initial="hidden"
        variants={fadeInUp}
        className="pt-24 pb-16 md:pt-32 md:pb-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-foreground mb-6 tracking-tight leading-tight">
                Perfect Tibetan Writing with{" "}
                <span className="text-primary">Yigly Checker</span>
              </h1>
              <p className="text-lg md:text-xl text-foreground-secondary mb-8 leading-relaxed">
                Professional AI-powered grammar checker designed for Tibetan
                language. Write with confidence, clarity, and cultural
                authenticity.
              </p>
              <div className="flex flex-col sm:flex-row gap-4">
                <Link
                  href="/writing"
                  className="inline-flex items-center justify-center px-6 py-3 bg-primary text-white text-base font-medium rounded-lg hover:bg-primary-hover active:bg-primary-active transition-colors shadow-sm"
                >
                  Start Writing Free
                  <svg
                    className="ml-2 h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 7l5 5m0 0l-5 5m5-5H6"
                    />
                  </svg>
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center px-6 py-3 bg-surface border border-border text-foreground text-base font-medium rounded-lg hover:bg-surface-hover transition-all"
                >
                  See How It Works
                </a>
              </div>
            </div>

            <div className="relative">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.3, duration: 0.5 }}
                className="bg-surface-elevated border border-border rounded-xl shadow-lg overflow-hidden"
              >
                <div className="bg-surface border-b border-border px-4 py-3 flex items-center">
                  <div className="flex space-x-2">
                    <div className="w-3 h-3 rounded-full bg-error opacity-80"></div>
                    <div className="w-3 h-3 rounded-full bg-warning opacity-80"></div>
                    <div className="w-3 h-3 rounded-full bg-success opacity-80"></div>
                  </div>
                  <div className="ml-4 text-sm font-medium text-foreground-secondary">
                    Editor
                  </div>
                </div>
                <div className="p-6">
                  <div className="bg-background border border-border-subtle rounded-lg p-4 font-tibetan text-lg min-h-[140px]">
                    <p className="text-foreground leading-relaxed">
                      {displayText}
                      <span className="inline-block w-0.5 h-5 bg-primary animate-pulse ml-0.5 align-middle"></span>
                    </p>
                    {correctedText && (
                      <>
                        <div className="my-4 border-t border-border-subtle"></div>
                        <p className="text-success leading-relaxed">
                          {correctedText}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.6, duration: 0.5 }}
                className="absolute -right-4 -bottom-4 bg-surface-elevated border border-border rounded-lg shadow-md px-4 py-2"
              >
                <div className="flex items-center space-x-2">
                  <svg
                    className="h-5 w-5 text-success"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="text-sm font-medium text-foreground">
                    AI Powered
                  </span>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Trusted By */}
      <section className="py-12 bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-center text-sm font-medium text-foreground-tertiary mb-8 uppercase tracking-wide">
            Trusted by institutions and organizations
          </p>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-8 items-center justify-items-center opacity-50">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-12 w-24 bg-surface-elevated border border-border-subtle rounded flex items-center justify-center hover:opacity-100 transition-opacity"
              >
                <span className="text-foreground-disabled text-xs font-medium">
                  LOGO {i}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <motion.section
        id="features"
        ref={featuresRef}
        animate={featuresControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-20 md:py-28"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
              Features That Make Writing Better
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
              Comprehensive tools to improve your Tibetan writing, from grammar
              corrections to style enhancement.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                title: "Grammar Correction",
                description:
                  "Detect and correct grammatical errors specific to Tibetan language structure.",
                icon: (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                ),
              },
              {
                title: "Cultural Sensitivity",
                description:
                  "Ensure your writing respects Tibetan cultural nuances and traditional forms.",
                icon: (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                ),
              },
              {
                title: "Dialect Support",
                description:
                  "Switch between different Tibetan dialects and regional writing styles.",
                icon: (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
                    />
                  </svg>
                ),
              },
              {
                title: "AI Powered",
                description:
                  "Advanced AI understands Tibetan syntax at a deep level for accurate corrections.",
                icon: (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M13 10V3L4 14h7v7l9-11h-7z"
                    />
                  </svg>
                ),
              },
            ].map((feature, idx) => (
              <motion.div
                key={idx}
                className="bg-surface-elevated border border-border rounded-lg p-6 hover:border-border-strong hover:shadow-md transition-all group"
                whileHover={{ y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary-subtle text-primary mb-4 group-hover:scale-110 transition-transform">
                  {feature.icon}
                </div>
                <h3 className="text-lg font-semibold text-foreground mb-2">
                  {feature.title}
                </h3>
                <p className="text-sm text-foreground-secondary leading-relaxed">
                  {feature.description}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* How It Works */}
      <motion.section
        id="how-it-works"
        ref={howItWorksRef}
        animate={howItWorksControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-20 md:py-28 bg-surface"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
              How Yigly Checker Works
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
              Simple process to perfect your Tibetan writing in minutes.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 mb-16">
            {[
              {
                title: "Write or Paste Text",
                description:
                  "Enter your Tibetan text directly or paste from any document.",
                step: "1",
              },
              {
                title: "Instant Analysis",
                description:
                  "Our AI performs deep analysis of your text in seconds.",
                step: "2",
              },
              {
                title: "Apply Corrections",
                description:
                  "Review suggestions and apply them with a single click.",
                step: "3",
              },
            ].map((step, idx) => (
              <div
                key={idx}
                className="flex flex-col items-center text-center relative"
              >
                <div className="w-14 h-14 rounded-full bg-primary text-white flex items-center justify-center text-xl font-bold mb-6 shadow-md">
                  {step.step}
                </div>
                <h3 className="text-xl font-semibold text-foreground mb-3">
                  {step.title}
                </h3>
                <p className="text-foreground-secondary leading-relaxed">
                  {step.description}
                </p>
                {idx < 2 && (
                  <div className="hidden md:block absolute top-7 left-1/2 w-full">
                    <svg
                      className="w-full h-0.5 text-border-strong"
                      viewBox="0 0 100 2"
                      preserveAspectRatio="none"
                    >
                      <line
                        x1="0"
                        y1="1"
                        x2="100"
                        y2="1"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeDasharray="5,5"
                      />
                    </svg>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="max-w-4xl mx-auto">
            <div className="bg-surface-elevated border border-border rounded-xl shadow-lg overflow-hidden">
              <div className="bg-surface border-b border-border px-6 py-3 flex items-center">
                <div className="flex space-x-2">
                  <div className="w-3 h-3 rounded-full bg-error opacity-80"></div>
                  <div className="w-3 h-3 rounded-full bg-warning opacity-80"></div>
                  <div className="w-3 h-3 rounded-full bg-success opacity-80"></div>
                </div>
                <div className="ml-4 text-sm font-medium text-foreground-secondary">
                  Yigly Checker Editor
                </div>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                  <div>
                    <h4 className="text-xs font-semibold text-foreground-tertiary uppercase tracking-wide mb-3">
                      Your Text
                    </h4>
                    <div className="bg-background border border-border-subtle rounded-lg p-4 font-tibetan text-base min-h-32">
                      <p className="text-foreground leading-relaxed">
                        བོད་ཡིག་འདི་ང་བྲིས་པ་ཡིན།
                        ང་ལ་ནོར་འཁྲུལ་ཡོད་ཡོད་མེད་མེད་ཞིབ་བཤེར་བྱེད་རོགས།
                      </p>
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-foreground-tertiary uppercase tracking-wide mb-3">
                      Corrected Text
                    </h4>
                    <div className="bg-background border border-border-subtle rounded-lg p-4 font-tibetan text-base min-h-32">
                      <p className="text-foreground leading-relaxed">
                        བོད་ཡིག་འདི་ང
                        <span className="text-success font-semibold">ས</span>
                        ་བྲིས་པ་ཡིན། ང་ལ་ནོར་འཁྲུལ་ཡོད་
                        <span className="line-through text-error opacity-60">
                          ཡོད་མེད་མེད་
                        </span>
                        <span className="text-success font-semibold">མེད་</span>
                        ཞིབ་བཤེར་བྱེད་རོགས།
                      </p>
                    </div>
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-foreground-tertiary uppercase tracking-wide mb-3">
                    Suggestions
                  </h4>
                  <div className="space-y-3">
                    <div className="bg-success-subtle border border-success/20 rounded-lg p-4">
                      <div className="flex items-start">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-success text-white mr-3 mt-0.5">
                          Grammar
                        </span>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-foreground mb-1">
                            Ergative particle needed after &quot;ང&quot; when
                            followed by &quot;བྲིས་&quot;
                          </p>
                          <p className="text-xs text-foreground-secondary">
                            Changed &quot;ང&quot; to &quot;ངས&quot; to indicate
                            the subject of the action.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-warning-subtle border border-warning/20 rounded-lg p-4">
                      <div className="flex items-start">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-warning text-white mr-3 mt-0.5">
                          Style
                        </span>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-foreground mb-1">
                            Redundant word repetition
                          </p>
                          <p className="text-xs text-foreground-secondary">
                            Removed repeated &quot;ཡོད་མེད་&quot; as once is
                            sufficient.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Testimonials */}
      <Testimonial />

      {/* Pricing */}
      <motion.section
        id="pricing"
        ref={pricingRef}
        animate={pricingControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-20 md:py-28 bg-surface"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
              Choose Your Plan
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
              Flexible pricing for individuals, educators, and organizations.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {[
              {
                name: "Free",
                price: "0",
                description:
                  "Basic grammar and spelling check for casual users.",
                features: [
                  "Basic Grammar Checking",
                  "Standard Spell Check",
                  "5 Documents Per Day",
                  "1,000 Words Per Check",
                  "Web Access Only",
                ],
              },
              {
                name: "Premium",
                price: "9.99",
                description:
                  "Advanced features for serious writers and students.",
                featured: true,
                features: [
                  "Advanced Grammar Checking",
                  "Complete Spell Check",
                  "Unlimited Documents",
                  "10,000 Words Per Check",
                  "Style Enhancement",
                  "All Dialects Support",
                  "Web & Mobile Access",
                  "Priority Support",
                ],
              },
              {
                name: "Enterprise",
                price: "Custom",
                description: "Custom solutions for organizations and schools.",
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
            ].map((plan, idx) => (
              <motion.div
                key={idx}
                className={`bg-surface-elevated border rounded-xl overflow-hidden transition-all ${
                  plan.featured
                    ? "border-primary shadow-lg md:scale-105 relative"
                    : "border-border hover:border-border-strong hover:shadow-md"
                }`}
                whileHover={{ y: plan.featured ? 0 : -4 }}
                transition={{ duration: 0.2 }}
              >
                {plan.featured && (
                  <div className="absolute top-0 right-0 bg-primary text-white text-xs font-semibold px-3 py-1 rounded-bl-lg">
                    POPULAR
                  </div>
                )}
                <div className="p-8 border-b border-border">
                  <h3 className="text-2xl font-bold text-foreground mb-2">
                    {plan.name}
                  </h3>
                  <div className="flex items-baseline mb-4">
                    {plan.price === "Custom" ? (
                      <span className="text-3xl font-bold text-foreground">
                        {plan.price}
                      </span>
                    ) : (
                      <>
                        <span className="text-4xl font-bold text-foreground">
                          ${plan.price}
                        </span>
                        {plan.price !== "0" && (
                          <span className="text-foreground-secondary ml-2">
                            /month
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <p className="text-foreground-secondary text-sm leading-relaxed">
                    {plan.description}
                  </p>
                </div>
                <div className="p-8">
                  <ul className="space-y-4 mb-8">
                    {plan.features.map((feature, fIdx) => (
                      <li key={fIdx} className="flex items-start">
                        <svg
                          className="h-5 w-5 text-success mr-3 mt-0.5 flex-shrink-0"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                            clipRule="evenodd"
                          />
                        </svg>
                        <span className="text-foreground-secondary text-sm">
                          {feature}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={plan.price === "Custom" ? "#contact" : "/writing"}
                    className={`block w-full py-3 px-4 rounded-lg text-center font-medium transition-all ${
                      plan.featured
                        ? "bg-primary text-white hover:bg-primary-hover active:bg-primary-active shadow-sm"
                        : "bg-surface border border-border text-foreground hover:bg-surface-hover hover:border-border-strong"
                    }`}
                  >
                    {plan.price === "Custom" ? "Contact Sales" : "Get Started"}
                  </Link>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>

      {/* FAQ Section */}
      <FaqSection />

      {/* Try Demo */}
      <TryDemo />

      {/* Contact Section */}
      <ContactUs />

      {/* Footer */}
      <Footer />

      {/* Tibetan Font */}
      <style jsx global>{`
        @font-face {
          font-family: "Tibetan";
          src: url("https://www.thlib.org/tools/scripts/tibetan-machine-uni.ttf")
            format("truetype");
          font-display: swap;
        }
        .font-tibetan {
          font-family: "Tibetan", sans-serif;
        }
      `}</style>
    </div>
  );
}
