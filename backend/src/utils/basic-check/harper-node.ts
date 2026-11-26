// Harper in Node (the backend's quick check). Kept apart from quick.service.ts so it can be loaded on
// its own (tests/unit/quick.harper.test.ts runs it in a real Node process).

import { toCorrections, type Linter } from './harper-lints';

/**
 * harper.js is an ES module and the backend is CommonJS: TypeScript would turn `import()` into
 * `require()`, which cannot load it. A real dynamic import, kept as is.
 */
const importEsm = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<unknown>;

interface HarperModule {
  LocalLinter: new (opts: { binary: unknown; dialect: number }) => {
    setup(): Promise<void>;
    lint(text: string, opts: { language: 'plaintext' }): Promise<Parameters<typeof toCorrections>[1]>;
  };
  Dialect: { British: number };
}

/** Loads Harper once; a failed load is tried again on the next call. */
export function harperLinter(): () => Promise<Linter> {
  let p: Promise<Linter> | null = null;
  return () => {
    p ??= (async () => {
      const harper = (await importEsm('harper.js')) as HarperModule;
      // The inlined binary: harper.js/binary reads the file through a URL path that breaks on Windows.
      const { binaryInlined: binary } = (await importEsm('harper.js/binaryInlined')) as { binaryInlined: unknown };
      // British English: closer to how our users write than American (research run, 2026-11-18).
      const linter = new harper.LocalLinter({ binary, dialect: harper.Dialect.British });
      await linter.setup();
      return { lint: (text: string) => linter.lint(text, { language: 'plaintext' }) };
    })();
    p.catch(() => (p = null));
    return p;
  };
}
