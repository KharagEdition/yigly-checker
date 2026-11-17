import { defineConfig } from "wxt";
import preact from "@preact/preset-vite";
import { apiHostPermission, resolveApiBase, resolveWebsiteOrigin } from "./src/config-build";

// Plan §5.7. Keep permissions minimal: every extra permission slows store review and widens what a
// compromised extension could do.
const apiBase = resolveApiBase(process.env.YIGLY_API_BASE_URL, process.env.NODE_ENV === "production");
const website = resolveWebsiteOrigin(process.env.YIGLY_WEBSITE_ORIGIN, process.env.NODE_ENV === "production");

export default defineConfig({
  srcDir: ".",
  outDir: ".output",
  vite: () => ({
    plugins: [preact()],
    define: {
      __YIGLY_API_BASE__: JSON.stringify(apiBase),
      __YIGLY_WEBSITE__: JSON.stringify(website),
    },
    build: { target: "es2022" },
  }),
  manifest: {
    name: "Yigly Checker",
    description: "Checks and improves the text you write in web pages, with support for Tibetan.",
    permissions: ["storage"],
    host_permissions: [apiHostPermission(apiBase)],
    externally_connectable: { matches: [`${website}/*`] },
    web_accessible_resources: [
      { resources: ["card.html", "fonts/*"], matches: ["https://*/*", "http://*/*"] },
    ],
    action: { default_title: "Yigly Checker" },
    icons: { 16: "icon/16.png", 32: "icon/32.png", 48: "icon/48.png", 128: "icon/128.png" },
  },
});
