import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Tauri expects a fixed port in dev and fails if it is taken.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // fs.allow: the instant check imports the shared rules from ../shared and ../backend (one copy).
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] }, fs: { allow: [".."] } },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "es2022", outDir: "dist" },
  // styles.css is read as text by styles.test.ts (the card look is CSS that jsdom cannot lay out).
  test: { environment: "jsdom", css: { include: [/styles\.css/] } },
});
