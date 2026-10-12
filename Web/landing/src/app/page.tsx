"use client";
import { useEffect } from "react";
import Head from "next/head";
import { motion, useAnimation } from "framer-motion";
import { useInView } from "react-intersection-observer";
import Footer from "./component/Footer";
import ContactUs from "./component/ContactUs";
import TryDemo from "./component/TryDemo";
import FaqSection from "./component/FaqSection";
import Testimonial from "./component/Testimonial";
import NavBar from "./component/NavBar";
import FeatureShowcase from "./component/FeatureShowcase";
import MobileAppSection from "./component/MobileAppSection";
import PricingSection from "./component/PricingSection";
import HeroProofreadDemo from "./component/HeroProofreadDemo";
import HowItWorksSection from "./component/HowItWorksSection";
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
                  className="inline-flex items-center justify-center px-6 py-3 bg-primary text-on-primary text-base font-medium rounded-lg hover:bg-primary-hover active:bg-primary-active transition-colors shadow-sm"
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
                  <HeroProofreadDemo />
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
          <FeatureShowcase />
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
        <HowItWorksSection />
      </motion.section>

      {/* Mobile App */}
      <MobileAppSection />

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
        <PricingSection />
      </motion.section>

      {/* FAQ Section */}
      <FaqSection />

      {/* Try Demo */}
      <TryDemo />

      {/* Contact Section */}
      <ContactUs />

      {/* Footer */}
      <Footer />
    </div>
  );
}
