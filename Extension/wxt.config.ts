import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "wxt";
import preact from "@preact/preset-vite";
import { DEV_PUBLIC_KEY, apiHostPermission, resolveApiBase, resolveBuildDate, resolveWebsiteOrigin, websiteOrigins } from "./src/config-build";

// Plan §5.7. Keep permissions minimal: every extra permission slows store review and widens what a
// compromised extension could do.
// Strict by default: only a public https host is accepted. YIGLY_ALLOW_LOCAL=1 (dev and e2e builds
// only, never a store build) also accepts http and local addresses.
const strict = process.env.YIGLY_ALLOW_LOCAL !== "1" || process.env.YIGLY_STORE_BUILD === "1";
const apiBase = resolveApiBase(process.env.YIGLY_API_BASE_URL, strict);
const website = resolveWebsiteOrigin(process.env.YIGLY_WEBSITE_ORIGIN, strict);
// yigly.app and the old yiglychecker.kharagedition.com: both may run the sign-in page.
const signinOrigins = websiteOrigins(website);
// Shown next to the version in Options and the popup: the built commit's date.
const buildDate = resolveBuildDate(process.env, () =>
  execFileSync("git", ["log", "-1", "--format=%cI"], { cwd: fileURLToPath(new URL(".", import.meta.url)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
);

// Harper's WebAssembly (the basic check, src/bg/basic.ts) goes into the package next to the worker,
// which loads it from its own origin. Copied from node_modules so the 20 MB file is not in git.
const harperWasm = fileURLToPath(new URL("./node_modules/harper.js/dist/harper_wasm_bg.wasm", import.meta.url));

export default defineConfig({
  hooks: {
    "build:publicAssets": (_wxt, files) => {
      files.push({ absoluteSrc: harperWasm, relativeDest: "harper/harper_wasm_bg.wasm" });
    },
  },
  srcDir: ".",
  // e2e builds (tests/e2e/build.mjs) go to their own folder with a local mock backend.
  outDir: process.env.YIGLY_OUT_DIR ?? ".output",
  vite: () => ({
    plugins: [preact()],
    define: {
      __YIGLY_API_BASE__: JSON.stringify(apiBase),
      __YIGLY_WEBSITE__: JSON.stringify(website),
      __YIGLY_SIGNIN_ORIGINS__: JSON.stringify(signinOrigins),
      __YIGLY_BUILD_DATE__: JSON.stringify(buildDate),
      // e2e builds only: an open shadow root so Playwright can see the overlay. Release: closed.
      __YIGLY_SHADOW_MODE__: JSON.stringify(process.env.YIGLY_E2E === "1" && process.env.YIGLY_STORE_BUILD !== "1" ? "open" : "closed"),
    },
    build: { target: "es2022" },
  }),
  manifest: {
    // Fixed dev/tester ID so the website's sign-in page can reach it; store builds leave it out.
    ...(process.env.YIGLY_STORE_BUILD === "1" ? {} : { key: DEV_PUBLIC_KEY }),
    name: "Yigly Checker",
    // Plan §2: Chrome and Edge 121+. Older browsers lack APIs the extension uses (storage.session,
    // match_origin_as_fallback, Intl.Segmenter), so the store must not offer it there (audit EXT-23).
    minimum_chrome_version: "121",
    description: "Checks and improves the text you write in web pages, with support for Tibetan.",
    permissions: ["storage"],
    host_permissions: [apiHostPermission(apiBase)],
    externally_connectable: { matches: signinOrigins.map((o) => `${o}/*`) },
    // No web_accessible_resources: the card is in the content script's closed shadow root (Phase 0
    // spike, plan §18), so pages cannot detect the extension by probing its files.
    // 'wasm-unsafe-eval' lets the service worker run Harper's WebAssembly (the basic check). It
    // allows compiling WebAssembly only; JavaScript eval stays blocked. Pages and remote code
    // cannot use it: script-src is still 'self' only.
    content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';" },
    action: { default_title: "Yigly Checker" },
    icons: { 16: "icon/16.png", 32: "icon/32.png", 48: "icon/48.png", 128: "icon/128.png" },
  },
});
