import type { MetadataRoute } from "next";
import { absoluteUrl, SITE_URL } from "@/lib/site";

// Open to all crawlers, including AI search crawlers (GPTBot, PerplexityBot,
// ClaudeBot, Google-Extended): being cited in AI answers is part of the plan.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: SITE_URL,
  };
}
