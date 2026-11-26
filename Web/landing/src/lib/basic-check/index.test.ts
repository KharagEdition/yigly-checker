import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { harperWasmUrl } from "./index";

const root = resolve(__dirname, "../../..");
const installed: string = JSON.parse(readFileSync(resolve(root, "node_modules/harper.js/package.json"), "utf8")).version;

describe("where Harper's WebAssembly is served", () => {
  it("has the harper.js version in the path", () => {
    expect(harperWasmUrl("3.2.0")).toBe("/harper/3.2.0/harper_wasm_bg.wasm");
  });

  it("refuses a missing or odd version instead of building a wrong URL", () => {
    expect(() => harperWasmUrl(undefined)).toThrow();
    expect(() => harperWasmUrl("")).toThrow();
    expect(() => harperWasmUrl("../3.2.0")).toThrow();
  });

  it("the site config passes the installed harper.js version to the page", () => {
    expect(nextConfig.env?.NEXT_PUBLIC_HARPER_VERSION).toBe(installed);
  });

  it("copy-harper puts the file where the page asks for it", { timeout: 30_000 }, () => {
    execFileSync(process.execPath, [resolve(root, "scripts/copy-harper.mjs")], { cwd: root, stdio: "pipe" });
    expect(existsSync(resolve(root, "public" + harperWasmUrl(installed)))).toBe(true);
  });
});
