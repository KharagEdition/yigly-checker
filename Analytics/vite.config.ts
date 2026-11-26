import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { buildCsp, buildHeadersFile, productionProblem } from "./csp.ts";

/**
 * Writes `_headers` (CSP, noindex, …) next to the build for Netlify. Sample builds (no API, no
 * Firebase) get a CSP for a placeholder API origin, so the page still runs under the same rules.
 */
function securityHeaders(env: Record<string, string>): Plugin {
  return {
    name: "yigly-security-headers",
    apply: "build",
    generateBundle() {
      const sample = env.VITE_DATA_SOURCE === "sample";
      const apiBaseUrl = env.VITE_API_BASE_URL || (sample ? "https://api.invalid" : "");
      const firebaseAuthDomain = env.VITE_FIREBASE_AUTH_DOMAIN || (sample ? "auth.invalid" : "");
      if (!apiBaseUrl || !firebaseAuthDomain) {
        this.error("Set VITE_API_BASE_URL and VITE_FIREBASE_AUTH_DOMAIN (or VITE_DATA_SOURCE=sample). See Analytics/README.md.");
      }
      const problem = productionProblem(process.env.CONTEXT, env);
      if (problem) this.error(problem);
      this.emitFile({ type: "asset", fileName: "_headers", source: buildHeadersFile({ apiBaseUrl, firebaseAuthDomain }) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), securityHeaders(env)],
    // The contract lives in ../shared/analytics-contract (types only); nothing else outside this folder.
    // `npm run preview` serves the build under the same CSP as production, so CSP breakage shows locally.
    preview: {
      port: 5181,
      strictPort: true,
      headers: {
        "Content-Security-Policy": buildCsp({
          apiBaseUrl: env.VITE_API_BASE_URL || "https://api.invalid",
          firebaseAuthDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "auth.invalid",
        }),
        "X-Robots-Tag": "noindex, nofollow, noarchive",
      },
    },
    server: { port: 5180, strictPort: true, fs: { allow: [".", "../shared/analytics-contract"] } },
    build: { target: "es2022", outDir: "dist", sourcemap: false },
    test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}", "csp.test.ts"] },
  };
});
