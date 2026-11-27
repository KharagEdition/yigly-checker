// Builds what the e2e tests need:
//  1. the extension into .output-e2e, pointed at the local mock backend and fake website in
//     serve.mjs (http://127.0.0.1:<port>). Never used for a store build. The port is
//     YIGLY_E2E_PORT if set, else 4321 if free, else any free port, so e2e runs in parallel
//     worktrees do not share one mock server. It is written to .output-e2e/e2e-port.json (port.ts).
//  2. the real-editor fixture pages (Lexical, ProseMirror, Quill) into tests/e2e/pages/dist.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { build } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const outDir = join(here, "..", "..", ".output-e2e");

/** Resolves to `port` if it can be bound on 127.0.0.1 right now (0: any free port, resolved). */
const tryPort = (port) =>
  new Promise((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(null));
    s.listen(port, "127.0.0.1", () => {
      const got = s.address().port;
      s.close(() => resolve(got));
    });
  });

let port;
if (process.env.YIGLY_E2E_PORT) {
  port = Number(process.env.YIGLY_E2E_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error(`YIGLY_E2E_PORT must be a port number 1024-65535, got "${process.env.YIGLY_E2E_PORT}".`);
    process.exit(1);
  }
} else {
  port = (await tryPort(4321)) ?? (await tryPort(0));
}
const origin = `http://127.0.0.1:${port}`;

const env = {
  ...process.env,
  YIGLY_ALLOW_LOCAL: "1",
  YIGLY_STORE_BUILD: "",
  YIGLY_API_BASE_URL: origin,
  YIGLY_WEBSITE_ORIGIN: origin,
  YIGLY_OUT_DIR: ".output-e2e",
  YIGLY_E2E: "1",
};
const r = spawnSync("npx", ["wxt", "build"], { env, stdio: "inherit", shell: process.platform === "win32" });
if (r.status !== 0) process.exit(r.status ?? 1);
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "e2e-port.json"), `${JSON.stringify({ port })}\n`);
console.warn(`e2e: mock server port ${port}`);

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
