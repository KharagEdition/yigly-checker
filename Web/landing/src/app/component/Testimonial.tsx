"use client";
import React from "react";
import { motion, useAnimation, type Variants } from "framer-motion";
import { useInView } from "react-intersection-observer";
import { useT } from "@/lib/i18n";

const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: "easeOut" },
  },
};

export default function Testimonial() {
  const t = useT();
  const controls = useAnimation();
  const [ref, inView] = useInView({ threshold: 0.1, triggerOnce: true });

  React.useEffect(() => {
    if (inView) controls.start("visible");
  }, [inView, controls]);

  return (
    <motion.section
      ref={ref}
      animate={controls}
      initial="hidden"
      variants={fadeInUp}
      className="py-20 md:py-28"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
            {t("testimonial.title")}
          </h2>
          <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
            {t("testimonial.intro")}
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            {
              quote:
                "As a Tibetan language teacher, Yigly Checker has become an essential tool in my classroom. My students' writing has improved dramatically.",
              author: "Tenzin Gyatso",
              role: "Language Instructor",
            },
            {
              quote:
                "I've been looking for a tool like this for years. It has helped me maintain my Tibetan writing skills while living abroad.",
              author: "Dawa Lhamo",
              role: "Journalist",
            },
            {
              quote:
                "The dialect support feature is incredible. I can switch between Central and Amdo Tibetan with ease for different audiences.",
              author: "Sonam Dorje",
              role: "Content Creator",
            },
          ].map((testimonial, idx) => (
            <motion.div
              key={idx}
              className="bg-surface-elevated border border-border rounded-lg p-6 hover:border-border-strong hover:shadow-md transition-all"
              whileHover={{ y: -4 }}
              transition={{ duration: 0.2 }}
            >
              <div className="flex items-center mb-4">
                <div className="w-12 h-12 rounded-full bg-primary-subtle flex items-center justify-center text-primary font-semibold text-lg mr-3">
                  {testimonial.author.charAt(0)}
                </div>
                <div>
                  <h3 className="font-semibold text-foreground text-base">
                    {testimonial.author}
                  </h3>
                  <p className="text-sm text-foreground-secondary">
                    {testimonial.role}
                  </p>
                </div>
              </div>
              <p className="text-foreground-secondary leading-relaxed text-sm">
                &quot;{testimonial.quote}&quot;
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
