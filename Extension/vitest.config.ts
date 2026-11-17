import { defineConfig } from "vitest/config";
import { WxtVitest } from "wxt/testing/vitest-plugin";

export default defineConfig({
  plugins: [WxtVitest()],
  define: {
    __YIGLY_API_BASE__: JSON.stringify("https://api.test.invalid"),
    __YIGLY_WEBSITE__: JSON.stringify("https://site.test.invalid"),
    __YIGLY_SHADOW_MODE__: JSON.stringify("open"),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["tests/unit/setup.ts"],
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
  },
});
