// Browser harness for the editor's instant check (on-device rules) and the AI check after it.
// Mounts TipTap + useReview with the real rules (Harper WebAssembly, the Tibetan engine) and the real
// api-client pointed at the local mock API (../selection-assist/mock-api.mjs). Never talks to production.
// Run from Web/landing:  node scripts/copy-harper.mjs; node e2e/selection-assist/mock-api.mjs  and
//   npx vite --config e2e/instant-check/vite.config.mts   then open http://localhost:5179/
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** The installed harper.js, as next.config.ts gives it to the site (lib/basic-check harperWasmUrl). */
const harperVersion: string = JSON.parse(readFileSync(here("../../node_modules/harper.js/package.json"), "utf8")).version;

export default defineConfig({
  root: here("."),
  // Harper's .wasm is served from the site's public/ folder, as on the real site.
  publicDir: here("../../public"),
  plugins: [
    react(),
    {
      name: "stub-firebase",
      enforce: "pre",
      resolveId: (source: string) => (/(^\.\/|\/lib\/)firebase$/.test(source) ? here("../selection-assist/stubs/firebase.ts") : null),
    },
  ],
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: here("../selection-assist/stubs/link.tsx") },
      { find: /^@\//, replacement: here("../../src/") },
    ],
  },
  define: {
    "process.env": JSON.stringify({ NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:4010", NEXT_PUBLIC_HARPER_VERSION: harperVersion, NODE_ENV: "development" }),
  },
  css: { postcss: { plugins: [] } },
  server: { port: 5179, strictPort: true, fs: { allow: [here("../../../..")] } },
});
