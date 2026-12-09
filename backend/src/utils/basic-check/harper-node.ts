// Harper in Node (the backend's quick check). Kept apart from quick.service.ts so it can be loaded on
// its own (tests/unit/quick.harper.test.ts runs it in a real Node process).

import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { toCorrections, type Linter } from './harper-lints';

/**
 * harper.js is an ES module and the backend is CommonJS: TypeScript would turn `import()` into
 * `require()`, which cannot load it. A real dynamic import, kept as is.
 */
const importEsm = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<unknown>;

interface BinaryModule {
  url: string | URL;
}

interface HarperModule {
  LocalLinter: new (opts: { binary: BinaryModule; dialect: number }) => {
    setup(): Promise<void>;
    lint(text: string, opts: { language: 'plaintext' }): Promise<Parameters<typeof toCorrections>[1]>;
  };
  Dialect: { British: number };
  createBinaryModuleFromUrl(url: string, glueFlavor: 'full' | 'slim'): BinaryModule;
}

/**
 * The WebAssembly bytes, read from node_modules, handed to Harper as a `blob:` URL.
 *
 * Not `harper.js/binaryInlined` (used until 2026-12-03): that is a 27 MB JavaScript file holding the
 * 20 MB binary as a base64 data URL. The source and the string stay on the V8 heap for good (about
 * +110 MB), and fetch() decodes the data URL through several large copies that glibc malloc keeps
 * (Linux, Ubuntu 24.04, Node 22: 646-734 MB RSS after load and 5 lints, one run in 25 at 1009 MB; the
 * blob URL: 386-471 MB, no outlier; Alpine/musl as in production: 503 → 371 MB).
 * Not `harper.js/binary` either: Harper reads its file:// URL with `new URL(url).pathname`, which is
 * wrong on Windows and for paths with non-ASCII characters, and it also loads the slim binary next
 * to it. Its `url` is still the reliable way to find the .wasm file (the package does not export it).
 */
async function wasmBlobUrl(): Promise<string> {
  const { binary } = (await importEsm('harper.js/binary')) as { binary: BinaryModule };
  const bytes = await readFile(fileURLToPath(binary.url));
  return URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
}

/** Loads Harper once; a failed load is tried again on the next call. */
export function harperLinter(): () => Promise<Linter> {
  let p: Promise<Linter> | null = null;
  return () => {
    p ??= (async () => {
      const harper = (await importEsm('harper.js')) as HarperModule;
      const url = await wasmBlobUrl();
      try {
        // British English: closer to how our users write than American (research run, 2026-11-18).
        const linter = new harper.LocalLinter({ binary: harper.createBinaryModuleFromUrl(url, 'full'), dialect: harper.Dialect.British });
        await linter.setup();
        return { lint: (text: string) => linter.lint(text, { language: 'plaintext' }) };
      } finally {
        // Compiled by now (harper.js keeps the instance, memoised by this URL): free the 20 MB copy.
        URL.revokeObjectURL(url);
      }
    })();
    p.catch(() => (p = null));
    return p;
  };
}
