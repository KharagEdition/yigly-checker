"use client";
import { useEffect, useState } from "react";
import Head from "next/head";
import { motion, useAnimation } from "framer-motion";
import { useInView } from "react-intersection-observer";
import TrustedSection from "./component/TrustedSection";
import NavBar from "./component/NavBar";
import Link from "next/link";
import Image from "next/image";

export default function Home() {
  // Animations for each section
  const fadeInUp = {
    hidden: { opacity: 0, y: 60 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.8 } },
  };

  // Hero controls
  const heroControls = useAnimation();
  const [heroRef, heroInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  // Features controls
  const featuresControls = useAnimation();
  const [featuresRef, featuresInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  // How it works controls
  const howItWorksControls = useAnimation();
  const [howItWorksRef, howItWorksInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  // Testimonials controls
  const testimonialsControls = useAnimation();
  const [testimonialsRef, testimonialsInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  // Pricing controls
  const pricingControls = useAnimation();
  const [pricingRef, pricingInView] = useInView({
    threshold: 0.1,
    triggerOnce: true,
  });

  // Trigger animations when in view
  useEffect(() => {
    if (heroInView) heroControls.start("visible");
    if (featuresInView) featuresControls.start("visible");
    if (howItWorksInView) howItWorksControls.start("visible");
    if (testimonialsInView) testimonialsControls.start("visible");
    if (pricingInView) pricingControls.start("visible");
  }, [
    heroInView,
    featuresInView,
    howItWorksInView,
    testimonialsInView,
    pricingInView,
    heroControls,
    featuresControls,
    howItWorksControls,
    testimonialsControls,
    pricingControls,
  ]);

  // Text typing animation for demo section
  const [displayText, setDisplayText] = useState("");
  const fullText = "འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན།";
  const [correctedText, setCorrectedText] = useState("");
  const correctedFullText =
    "འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན།";

  useEffect(() => {
    if (displayText.length < fullText.length) {
      const timeoutId = setTimeout(() => {
        setDisplayText(fullText.slice(0, displayText.length + 1));
      }, 150);

      return () => clearTimeout(timeoutId);
    } else {
      // Start showing corrected text after original text is fully displayed
      setTimeout(() => {
        let index = 0;
        const interval = setInterval(() => {
          if (index <= correctedFullText.length) {
            setCorrectedText(correctedFullText.slice(0, index));
            index++;
          } else {
            clearInterval(interval);
          }
        }, 150);
      }, 1000);
    }
  }, [displayText]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 to-white">
      <Head>
        <title>Yigly Checker - Tibetan Grammar Checker</title>
        <meta
          name="description"
          content="Professional Tibetan grammar checker - improve your writing instantly."
        />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <NavBar />
      {/* Hero Section */}
      <motion.section
        ref={heroRef}
        animate={heroControls}
        initial="hidden"
        variants={fadeInUp}
        className="pt-24 pb-12 md:pt-32 md:pb-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div>
              <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6">
                Perfect Tibetan Writing with{" "}
                <span className="text-blue-600">Yigly Checker</span>
              </h1>
              <p className="text-lg text-gray-600 mb-8">
                The first intelligent grammar checker designed specifically for
                Tibetan language. Write with confidence, clarity, and cultural
                authenticity.
              </p>
              <div className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4">
                <Link
                  href="/writing"
                  className="px-8 py-3 bg-blue-600 text-white text-center rounded-md hover:bg-blue-700 transition-colors font-medium"
                >
                  Start Writing For Free
                </Link>
                <a
                  href="#how-it-works"
                  className="px-8 py-3 bg-gray-100 text-gray-800 text-center rounded-md hover:bg-gray-200 transition-colors font-medium"
                >
                  See How It Works
                </a>
              </div>
            </div>
            <div className="relative h-64 md:h-auto">
              <div className="bg-white shadow-xl rounded-lg p-6 transform rotate-1 transition-transform hover:rotate-0">
                <div className="mb-4 flex items-center">
                  <div className="w-3 h-3 bg-red-500 rounded-full mr-2"></div>
                  <div className="w-3 h-3 bg-yellow-500 rounded-full mr-2"></div>
                  <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                </div>
                <div className="bg-gray-50 p-4 rounded-md font-tibetan text-lg">
                  <p className="text-gray-800">
                    {displayText}
                    <span className="animate-blink">|</span>
                  </p>
                  <hr className="my-4 border-gray-200" />
                  <p className="text-green-600">{correctedText}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Brands Section */}
      <TrustedSection />

      {/* Features Section */}
      <motion.section
        id="features"
        ref={featuresRef}
        animate={featuresControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-20 md:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              Features That Make Writing Better
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-gray-600">
              Yigly Checker provides comprehensive tools to improve your Tibetan
              writing, from grammar corrections to style enhancement.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                title: "Grammar Correction",
                description:
                  "Detect and correct grammatical errors specific to Tibetan language structure.",
                icon: (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-8 w-8 text-blue-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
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
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-8 w-8 text-blue-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418"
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
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-8 w-8 text-blue-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
                    />
                  </svg>
                ),
              },
              {
                title: "AI Powered",
                description:
                  "Our advanced AI understands Tibetan syntax at a deep level for accurate corrections.",
                icon: (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-8 w-8 text-blue-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 10V3L4 14h7v7l9-11h-7z"
                    />
                  </svg>
                ),
              },
            ].map((feature, index) => (
              <motion.div
                key={index}
                className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow"
                whileHover={{ y: -5 }}
                transition={{ duration: 0.3 }}
              >
                <div className="mb-4">{feature.icon}</div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  {feature.title}
                </h3>
                <p className="text-gray-600">{feature.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>
      <motion.section
        id="how-it-works"
        ref={howItWorksRef}
        animate={howItWorksControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-20 md:py-24 bg-gray-50"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              How Yigly Checker Works
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-gray-600">
              Our simple process helps you perfect your Tibetan writing in
              minutes.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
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
            ].map((step, index) => (
              <div
                key={index}
                className="flex flex-col items-center text-center"
              >
                <div className="w-16 h-16 rounded-full bg-blue-600 text-white flex items-center justify-center text-2xl font-bold mb-6">
                  {step.step}
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  {step.title}
                </h3>
                <p className="text-gray-600">{step.description}</p>

                {index < 2 && (
                  <div className="hidden md:block absolute transform translate-x-32">
                    <svg
                      className="w-8 h-8 text-blue-600"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-16 flex justify-center">
            <div className="relative w-full max-w-4xl">
              <div className="bg-white shadow-xl rounded-lg overflow-hidden">
                <div className="bg-gray-800 px-6 py-4 flex items-center">
                  <div className="flex space-x-2">
                    <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                    <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                    <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                  </div>
                  <div className="ml-4 text-white text-sm">
                    Yigly Checker Editor
                  </div>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <h4 className="text-sm uppercase text-gray-500 font-semibold mb-2">
                        Your Text
                      </h4>
                      <div className="bg-gray-50 p-4 rounded-md font-tibetan min-h-32">
                        <p className="text-gray-800">
                          བོད་ཡིག་འདི་ང་བྲིས་པ་ཡིན།
                          ང་ལ་ནོར་འཁྲུལ་ཡོད་ཡོད་མེད་མེད་ཞིབ་བཤེར་བྱེད་རོགས།
                        </p>
                      </div>
                    </div>
                    <div>
                      <h4 className="text-sm uppercase text-gray-500 font-semibold mb-2">
                        Corrected Text
                      </h4>
                      <div className="bg-gray-50 p-4 rounded-md font-tibetan min-h-32">
                        <p className="text-gray-800">
                          བོད་ཡིག་འདི་ང<span className="text-green-600">ས</span>
                          ་བྲིས་པ་ཡིན། ང་ལ་ནོར་འཁྲུལ་ཡོད་
                          <span className="line-through text-red-600">
                            ཡོད་མེད་མེད་
                          </span>
                          <span className="text-green-600">མེད་</span>
                          ཞིབ་བཤེར་བྱེད་རོགས།
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-6">
                    <h4 className="text-sm uppercase text-gray-500 font-semibold mb-2">
                      Suggestions
                    </h4>
                    <div className="bg-gray-50 p-4 rounded-md">
                      <div className="flex items-start mb-4">
                        <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded mr-2">
                          Grammar
                        </span>
                        <div>
                          <p className="text-gray-800 mb-1">
                            Ergative particle needed after &quot;ང&quot; when
                            followed by &quot;བྲིས་&quot;
                          </p>
                          <p className="text-sm text-gray-600">
                            Changed &quot;ང&quot; to &quot;ངས&quot; to indicate
                            the subject of the action.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start">
                        <span className="bg-yellow-100 text-yellow-800 text-xs px-2 py-1 rounded mr-2">
                          Style
                        </span>
                        <div>
                          <p className="text-gray-800 mb-1">
                            Redundant word repetition
                          </p>
                          <p className="text-sm text-gray-600">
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
      <motion.section
        ref={testimonialsRef}
        animate={testimonialsControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-16 md:py-24"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              What Our Users Say
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-gray-600">
              Yigly Checker is helping writers, students, and professionals
              across the Tibetan-speaking world.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                quote:
                  "As a Tibetan language teacher, Yigly Checker has become an essential tool in my classroom. My students' writing has improved dramatically.",
                author: "Tenzin Gyatso",
                role: "Language Instructor",
                image: "/api/placeholder/64/64",
              },
              {
                quote:
                  "I've been looking for a tool like this for years. It has helped me maintain my Tibetan writing skills while living abroad.",
                author: "Dawa Lhamo",
                role: "Journalist",
                image: "/api/placeholder/64/64",
              },
              {
                quote:
                  "The dialect support feature is incredible. I can switch between Central and Amdo Tibetan with ease for different audiences.",
                author: "Sonam Dorje",
                role: "Content Creator",
                image: "/api/placeholder/64/64",
              },
            ].map((testimonial, index) => (
              <motion.div
                key={index}
                className="bg-white p-6 rounded-lg shadow-md"
                whileHover={{ y: -5 }}
                transition={{ duration: 0.3 }}
              >
                <div className="flex items-center mb-4">
                  <div className="w-12 h-12 rounded-full overflow-hidden mr-4">
                    <img src={testimonial.image} alt={testimonial.author} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">
                      {testimonial.author}
                    </h3>
                    <p className="text-sm text-gray-600">{testimonial.role}</p>
                  </div>
                </div>
                <p className="text-gray-700 italic">{testimonial.quote}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>
      <motion.section
        id="pricing"
        ref={pricingRef}
        animate={pricingControls}
        initial="hidden"
        variants={fadeInUp}
        className="py-16 md:py-24 bg-gray-50"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              Choose Your Plan
            </h2>
            <p className="max-w-2xl mx-auto text-lg text-gray-600">
              Flexible pricing for individuals, educators, and organizations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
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
                price: "Contact Us",
                description: "Custom solutions for organizations and schools.",
                features: [
                  "Everything in Premium",
                  "Custom Dictionary",
                  "API Access",
                  "Team Management",
                  "Advanced Analytics",
                  "Dedicated Support",
                  "Custom Deployment Options",
                ],
              },
            ].map((plan, index) => (
              <motion.div
                key={index}
                className={`bg-white rounded-lg shadow-md overflow-hidden ${
                  plan.featured
                    ? "ring-2 ring-blue-600 transform md:scale-105"
                    : ""
                }`}
                whileHover={{ y: -5 }}
                transition={{ duration: 0.3 }}
              >
                <div
                  className={`p-8 ${
                    plan.featured
                      ? "bg-blue-600 text-white"
                      : "bg-white text-gray-900"
                  }`}
                >
                  <h3 className="text-2xl font-bold mb-2">{plan.name}</h3>
                  <div className="flex items-end mb-4">
                    {plan.price === "Contact Us" ? (
                      <span className="text-3xl font-bold">{plan.price}</span>
                    ) : (
                      <>
                        <span className="text-3xl font-bold">
                          ${plan.price}
                        </span>
                        {plan.price !== "0" && (
                          <span className="text-lg ml-1">/month</span>
                        )}
                      </>
                    )}
                  </div>
                  <p
                    className={`${
                      plan.featured ? "text-blue-100" : "text-gray-600"
                    }`}
                  >
                    {plan.description}
                  </p>
                </div>
                <div className="p-8">
                  <ul className="space-y-4">
                    {plan.features.map((feature, featureIndex) => (
                      <li key={featureIndex} className="flex items-start">
                        <svg
                          className="h-5 w-5 text-green-500 mr-2 mt-1"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                            clipRule="evenodd"
                          />
                        </svg>
                        <span className="text-gray-700">{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-8">
                    <a
                      href="#"
                      className={`block w-full py-3 px-4 rounded-md text-center font-medium ${
                        plan.featured
                          ? "bg-blue-600 text-white hover:bg-blue-700"
                          : "bg-gray-100 text-gray-800 hover:bg-gray-200"
                      } transition-colors`}
                    >
                      {plan.price === "Contact Us"
                        ? "Contact Sales"
                        : "Get Started"}
                    </a>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.section>
      <section className="py-16 md:py-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
              Frequently Asked Questions
            </h2>
            <p className="text-lg text-gray-600">
              Have questions? We&apos;ve got answers.
            </p>
          </div>

          <div className="space-y-6">
            {[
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
                question:
                  "Is there a special discount for students and educators?",
                answer:
                  "Yes! We offer a 50% discount for verified students and educators. Contact our support team with your academic credentials to apply for the discount.",
              },
              {
                question:
                  "How does Yigly Checker handle specialized terminology?",
                answer:
                  "Premium and Enterprise users can create custom dictionaries to include specialized terminology relevant to their field, such as medical, legal, or technical terms in Tibetan.",
              },
            ].map((faq, index) => (
              <div key={index} className="bg-white rounded-lg shadow-md p-6">
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  {faq.question}
                </h3>
                <p className="text-gray-600">{faq.answer}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-16 md:py-24 bg-blue-600">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-6">
            Ready to Perfect Your Tibetan Writing?
          </h2>
          <p className="text-xl text-blue-100 mb-8 max-w-3xl mx-auto">
            Join thousands of writers, students, and professionals who trust
            Yigly Checker for flawless Tibetan writing.
          </p>
          <div className="flex flex-col sm:flex-row justify-center space-y-4 sm:space-y-0 sm:space-x-4">
            <a
              href="#"
              className="px-8 py-4 bg-white text-blue-600 rounded-md hover:bg-blue-50 transition-colors font-medium text-lg"
            >
              Try Yigly Checker Free
            </a>
            <a
              href="#"
              className="px-8 py-4 bg-blue-700 text-white rounded-md hover:bg-blue-800 transition-colors font-medium text-lg"
            >
              View Demo
            </a>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="py-16 md:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div>
              <h2 className="text-3xl font-bold text-gray-900 mb-6">
                Contact Us
              </h2>
              <p className="text-lg text-gray-600 mb-8">
                Have questions or need support? Our team is here to help you
                with any inquiries.
              </p>
              <div className="space-y-4">
                <div className="flex items-start">
                  <svg
                    className="h-6 w-6 text-blue-600 mt-1 mr-3"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                    />
                  </svg>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">
                      Email
                    </h3>
                    <p className="text-gray-600">tashi@kharagedition.com</p>
                  </div>
                </div>
                <div className="flex items-start">
                  <svg
                    className="h-6 w-6 text-blue-600 mt-1 mr-3"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                    />
                  </svg>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">
                      Phone
                    </h3>
                    <p className="text-gray-600">+1 (416) 720-4936</p>
                  </div>
                </div>
                <div className="flex items-start">
                  <svg
                    className="h-6 w-6 text-blue-600 mt-1 mr-3"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">
                      Office
                    </h3>
                    <p className="text-gray-600">
                      Islington Avenue, Toronto, ON, Canada
                    </p>
                  </div>
                </div>
              </div>
            </div>
            <div>
              <form className="bg-white rounded-lg shadow-md p-6">
                <div className="mb-4">
                  <label
                    className="block text-gray-700 text-sm font-medium mb-2"
                    htmlFor="name"
                  >
                    Name
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    type="text"
                    id="name"
                    placeholder="Your name"
                  />
                </div>
                <div className="mb-4">
                  <label
                    className="block text-gray-700 text-sm font-medium mb-2"
                    htmlFor="email"
                  >
                    Email
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    type="email"
                    id="email"
                    placeholder="Your email"
                  />
                </div>
                <div className="mb-4">
                  <label
                    className="block text-gray-700 text-sm font-medium mb-2"
                    htmlFor="subject"
                  >
                    Subject
                  </label>
                  <input
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    type="text"
                    id="subject"
                    placeholder="Subject"
                  />
                </div>
                <div className="mb-6">
                  <label
                    className="block text-gray-700 text-sm font-medium mb-2"
                    htmlFor="message"
                  >
                    Message
                  </label>
                  <textarea
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    id="message"
                    rows={4}
                    placeholder="Your message"
                  ></textarea>
                </div>
                <button
                  type="submit"
                  className="w-full bg-blue-600 text-white py-3 px-4 rounded-md hover:bg-blue-700 transition-colors font-medium"
                >
                  Send Message
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>
      {/* Footer */}
      <footer className="bg-gray-800 text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div>
              <div className="flex items-center mb-4">
                <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-lg mr-2">
                  <Image
                    src="/app-icon.png"
                    alt="Yigly Checker Logo"
                    width={40}
                    height={40}
                    className="rounded-lg object-contain"
                  />
                </div>
                <span className="text-xl font-semibold">Yigly Checker</span>
              </div>
              <p className="text-gray-300 mb-4">
                The most accurate grammar checker for writers, students, and
                professionals.
              </p>
              <div className="flex space-x-4">
                <a
                  href="#"
                  className="text-gray-300 hover:text-white transition-colors"
                >
                  <svg
                    className="h-6 w-6"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M24 4.557c-.883.392-1.832.656-2.828.775 1.017-.609 1.798-1.574 2.165-2.724-.951.564-2.005.974-3.127 1.195-.897-.957-2.178-1.555-3.594-1.555-3.179 0-5.515 2.966-4.797 6.045-4.091-.205-7.719-2.165-10.148-5.144-1.29 2.213-.669 5.108 1.523 6.574-.806-.026-1.566-.247-2.229-.616-.054 2.281 1.581 4.415 3.949 4.89-.693.188-1.452.232-2.224.084.626 1.956 2.444 3.379 4.6 3.419-2.07 1.623-4.678 2.348-7.29 2.04 2.179 1.397 4.768 2.212 7.548 2.212 9.142 0 14.307-7.721 13.995-14.646.962-.695 1.797-1.562 2.457-2.549z" />
                  </svg>
                </a>
                <a
                  href="#"
                  className="text-gray-300 hover:text-white transition-colors"
                >
                  <svg
                    className="h-6 w-6"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M22.675 0h-21.35c-.732 0-1.325.593-1.325 1.325v21.351c0 .731.593 1.324 1.325 1.324h11.495v-9.294h-3.128v-3.622h3.128v-2.671c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12v9.293h6.116c.73 0 1.323-.593 1.323-1.325v-21.35c0-.732-.593-1.325-1.325-1.325z" />
                  </svg>
                </a>
                <a
                  href="#"
                  className="text-gray-300 hover:text-white transition-colors"
                >
                  <svg
                    className="h-6 w-6"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                </a>
              </div>
            </div>
            <div>
              <h3 className="text-lg font-semibold mb-4">Product</h3>
              <ul className="space-y-2">
                <li>
                  <a
                    href="#features"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Features
                  </a>
                </li>
                <li>
                  <a
                    href="#pricing"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Pricing
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Testimonials
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    API
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Downloads
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-lg font-semibold mb-4">Resources</h3>
              <ul className="space-y-2">
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Documentation
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Tutorials
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Blog
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Support
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Community
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-lg font-semibold mb-4">Company</h3>
              <ul className="space-y-2">
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    About Us
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Careers
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Press
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="text-gray-300 hover:text-white transition-colors"
                  >
                    Terms of Service
                  </a>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-12 pt-8 border-t border-gray-700 text-center text-gray-400">
            <p>
              &copy; {new Date().getFullYear()} Yigly Checker. All rights
              reserved.
            </p>
          </div>
        </div>
      </footer>
      {/* Add CSS for Font */}
      <style jsx global>{`
        @font-face {
          font-family: "Tibetan";
          src: url("https://www.thlib.org/tools/scripts/tibetan-machine-uni.ttf")
            format("truetype");
        }
        .font-tibetan {
          font-family: "Tibetan", sans-serif;
        }
        .animate-blink {
          animation: blink 1s infinite;
        }
        @keyframes blink {
          0%,
          100% {
            opacity: 1;
          }
          50% {
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
