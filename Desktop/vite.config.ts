import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { buildDate } from "./scripts/build-date.mjs";

/** The folders the dev server may serve (see fs.allow below; pinned by src/lib/rules.test.ts). */
export const DEV_FS_ALLOW = [".", "../shared", "../backend/src/utils"];

// Tauri expects a fixed port in dev and fails if it is taken.
export default defineConfig({
  plugins: [react()],
  // Build-time constants (declared in src/build-info.d.ts).
  define: { __BUILD_DATE__: JSON.stringify(buildDate()) },
  clearScreen: false,
  // fs.allow: the dev server serves this folder, and the instant check's shared rules from
  // ../shared and the backend's rules code they re-export (one copy). Nothing else of the repo.
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] }, fs: { allow: DEV_FS_ALLOW } },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "es2022", outDir: "dist" },
  // styles.css is read as text by styles.test.ts (the card look is CSS that jsdom cannot lay out).
  test: { environment: "jsdom", css: { include: [/styles\.css/] } },
});
