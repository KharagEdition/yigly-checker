// Copies Harper's WebAssembly (the English grammar rules that run in the browser) into public/harper/,
// so the site serves it itself (CSP: connect-src 'self'). Runs before `npm run dev` and `npm run build`.
// The file is about 20 MB (8 MB over the wire, cached); the editor loads it only when someone writes.
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from = resolve(root, "node_modules/harper.js/dist/harper_wasm_bg.wasm");
// One folder per version (public/harper/<version>/), the path src/lib/basic-check harperWasmUrl builds
// from the same package.json (next.config.ts), so a new harper.js never meets a cached old WebAssembly.
const { version } = JSON.parse(readFileSync(resolve(root, "node_modules/harper.js/package.json"), "utf8"));
if (!/^[0-9A-Za-z.+-]+$/.test(version ?? "")) throw new Error(`harper: unexpected version ${version}`);
const dir = resolve(root, "public/harper");
rmSync(dir, { recursive: true, force: true }); // older versions' copies
const to = resolve(dir, version, "harper_wasm_bg.wasm");
mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
console.log(`harper: copied ${(statSync(to).size / 1e6).toFixed(1)} MB to public/harper/${version}/`);
