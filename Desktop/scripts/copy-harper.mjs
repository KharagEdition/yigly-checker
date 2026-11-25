// Copies Harper's WebAssembly (the English grammar rules that run on this device) into public/harper/,
// bundled with the app (never downloaded). Runs before `npm run dev` and `npm run build`.
// About 20 MB; the hidden rules window loads it only when English is checked.
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from = resolve(root, "node_modules/harper.js/dist/harper_wasm_bg.wasm");
const to = resolve(root, "public/harper/harper_wasm_bg.wasm");
mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
console.log(`harper: copied ${(statSync(to).size / 1e6).toFixed(1)} MB to public/harper/`);
