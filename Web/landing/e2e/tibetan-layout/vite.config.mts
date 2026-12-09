// Browser harness for the Tibetan layout of the signed-in pages (profile, editor): they need a signed-in
// user, so useAuth is a stub with a fake Free user and no Firebase. API calls go to the local mock
// (../selection-assist/mock-api.mjs), never to production.
// Run from Web/landing:  node e2e/selection-assist/mock-api.mjs  and
//   npx vite --config e2e/tibetan-layout/vite.config.mts   then open
//   http://localhost:5180/?page=profile&lang=bo   (page=profile|editor, lang=en|bo, plan=free|starter|premium,
//   quota=ai-out|paused|admin|new-free|new-starter|new-premium: see stubs/auth.tsx)
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here("."),
  publicDir: here("../../public"),
  plugins: [
    react(),
    {
      name: "stub-firebase-and-auth",
      enforce: "pre",
      resolveId: (source: string) => {
        // After the @/ alias the path can mix \ and / on Windows.
        if (/(^\.\/|[\\/]lib[\\/])firebase$/.test(source)) return here("./stubs/firebase.ts");
        if (/contexts\/AuthContext$/.test(source)) return here("./stubs/auth.tsx");
        return null;
      },
    },
  ],
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: here("../selection-assist/stubs/link.tsx") },
      { find: /^next\/navigation$/, replacement: here("./stubs/navigation.ts") },
      { find: /^@\//, replacement: here("../../src/") },
    ],
  },
  define: {
    "process.env": JSON.stringify({ NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:4010", NODE_ENV: "development" }),
  },
  css: { postcss: { plugins: [] } },
  server: { port: 5180, strictPort: true, fs: { allow: [here("../../../..")] } },
});
