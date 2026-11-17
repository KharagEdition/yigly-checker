// Builds what the e2e tests need:
//  1. the extension into .output-e2e, pointed at the local mock backend and fake website in
//     serve.mjs (http://127.0.0.1:4321). Never used for a store build.
//  2. the real-editor fixture pages (Lexical, ProseMirror, Quill) into tests/e2e/pages/dist.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { build } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));

const env = {
  ...process.env,
  YIGLY_ALLOW_LOCAL: "1",
  YIGLY_STORE_BUILD: "",
  YIGLY_API_BASE_URL: "http://127.0.0.1:4321",
  YIGLY_WEBSITE_ORIGIN: "http://127.0.0.1:4321",
  YIGLY_OUT_DIR: ".output-e2e",
  YIGLY_E2E: "1",
};
const r = spawnSync("npx", ["wxt", "build"], { env, stdio: "inherit", shell: process.platform === "win32" });
if (r.status !== 0) process.exit(r.status ?? 1);

await build({
  configFile: false,
  logLevel: "warn",
  build: {
    outDir: join(here, "pages", "dist"),
    emptyOutDir: true,
    target: "es2022",
    minify: false,
    lib: false,
    rollupOptions: {
      input: {
        lexical: join(here, "editors", "lexical.ts"),
        prosemirror: join(here, "editors", "prosemirror.ts"),
        quill: join(here, "editors", "quill.ts"),
      },
      output: { entryFileNames: "[name].js", format: "es" },
    },
  },
});
