"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n";

const TryDemo = () => {
  const t = useT();
  return (
    <section className="py-20 md:py-28 bg-[#1155cc] relative overflow-hidden">
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-10">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)`,
            backgroundSize: "32px 32px",
            color: "white",
          }}
        />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white mb-6 tracking-tight">
            {t("try.title")}
          </h2>
          <p className="text-lg md:text-xl text-white/90 mb-10 leading-relaxed">
            {t("try.body")}
          </p>

          <div className="flex flex-col sm:flex-row justify-center gap-4 mb-12">
            <Link
              href="/writing"
              data-cta="start_writing"
              data-cta-location="try_section"
              className="inline-flex items-center justify-center px-8 py-4 bg-white text-[#1155cc] rounded-lg hover:bg-white/95 active:bg-white/90 transition-all font-semibold text-lg shadow-lg hover:shadow-xl group"
            >
              {t("try.cta")}
              <svg
                className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform"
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
            </Link>
            <a
              href="#how-it-works"
              data-cta="how_it_works"
              data-cta-location="try_section"
              className="inline-flex items-center justify-center px-8 py-4 bg-white/10 backdrop-blur-sm text-white rounded-lg hover:bg-white/20 transition-all font-semibold text-lg border border-white/20"
            >
              {t("try.demo")}
            </a>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-8 max-w-2xl mx-auto pt-8 border-t border-white/20">
            <div>
              <div className="text-3xl md:text-4xl font-bold text-white mb-2">
                10K+
              </div>
              <div className="text-sm text-white/80">{t("try.users")}</div>
            </div>
            <div>
              <div className="text-3xl md:text-4xl font-bold text-white mb-2">
                95%
              </div>
              <div className="text-sm text-white/80">{t("try.accuracy")}</div>
            </div>
            <div>
              <div className="text-3xl md:text-4xl font-bold text-white mb-2">
                24/7
              </div>
              <div className="text-sm text-white/80">{t("try.support")}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default TryDemo;
