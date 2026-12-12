import { defineConfig } from "vitest/config";
import { WxtVitest } from "wxt/testing/vitest-plugin";

export default defineConfig({
  plugins: [WxtVitest()],
  define: {
    __YIGLY_API_BASE__: JSON.stringify("https://api.test.invalid"),
    __YIGLY_WEBSITE__: JSON.stringify("https://site.test.invalid"),
    __YIGLY_SIGNIN_ORIGINS__: JSON.stringify(["https://site.test.invalid"]),
    __YIGLY_SHADOW_MODE__: JSON.stringify("open"),
    __YIGLY_BUILD_DATE__: JSON.stringify("2026-11-30T17:30:00.000Z"),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["tests/unit/setup.ts"],
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
  },
});
