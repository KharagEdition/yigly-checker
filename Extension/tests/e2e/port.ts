// The mock server's port for this e2e run. The port is baked into the e2e build (API base URL,
// website origin, externally_connectable), so build.mjs picks it and writes it next to the build;
// the Playwright config, the fixtures and serve.mjs all read it from there.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PORT_FILE = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", ".output-e2e", "e2e-port.json");
export const DEFAULT_PORT = 4321;

export function e2ePort(): number {
  try {
    const port = (JSON.parse(readFileSync(PORT_FILE, "utf8")) as { port?: unknown }).port;
    if (Number.isInteger(port) && (port as number) > 0 && (port as number) < 65536) return port as number;
  } catch {
    // Not built yet: the fixtures say so when a test starts.
  }
  return DEFAULT_PORT;
}
