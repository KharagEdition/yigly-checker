// Builds the extension for e2e tests into .output-e2e, pointed at the local mock backend and fake
// website in serve.mjs (http://127.0.0.1:4321). Never used for a store build.
import { spawnSync } from "node:child_process";

const env = {
  ...process.env,
  YIGLY_ALLOW_LOCAL: "1",
  YIGLY_STORE_BUILD: "",
  YIGLY_API_BASE_URL: "http://127.0.0.1:4321",
  YIGLY_WEBSITE_ORIGIN: "http://127.0.0.1:4321",
  YIGLY_OUT_DIR: ".output-e2e",
};
const r = spawnSync("npx", ["wxt", "build"], { env, stdio: "inherit", shell: process.platform === "win32" });
process.exit(r.status ?? 1);
