// Browser harness for selection assist (docs/engineering/SELECTION-ASSIST.md §6, phase 2).
// Mounts the real editor pieces (TipTap + useSelectionAssist + SelectionAssistView + editor.css) with the
// real api-client, pointed at the local mock API (mock-api.mjs). Never talks to production.
// Run from Web/landing:  node e2e/selection-assist/mock-api.mjs  and  npx vite --config e2e/selection-assist/vite.config.mts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here("."),
  plugins: [
    react(),
    {
      // Sign-in is not part of this test: no Firebase, a fixed token per plan (set by the harness).
      name: "stub-firebase",
      enforce: "pre",
      resolveId: (source: string) => (/(^\.\/|\/lib\/)firebase$/.test(source) ? here("./stubs/firebase.ts") : null),
    },
  ],
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: here("./stubs/link.tsx") },
      { find: /^@\//, replacement: here("../../src/") },
    ],
  },
  define: {
    "process.env": JSON.stringify({ NEXT_PUBLIC_API_BASE_URL: "http://localhost:4010", NODE_ENV: "development" }),
  },
  // The site's PostCSS config is for Tailwind in Next; editor.css is plain CSS.
  css: { postcss: { plugins: [] } },
  server: { port: 5178, strictPort: true, fs: { allow: [here("../..")] } },
});
