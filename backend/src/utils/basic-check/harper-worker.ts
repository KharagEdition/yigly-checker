/**
 * The Harper worker thread (harper-pool.ts starts it). Loads Harper once (harper-node.ts), then lints
 * one text per message and answers with plain lints (PlainLint): harper.js's Lint objects live in
 * this thread's WebAssembly memory and cannot cross threads, so their fields are copied out and the
 * objects freed at once (not left to the finalizers, which only run when the thread is idle).
 *
 * Messages in: { id, text }. Out: { ready: true } after loading, { loadError } if Harper cannot load,
 * { id, lints } or { id, error } per text. User text stays in memory; nothing is logged here.
 */
import { parentPort } from 'worker_threads';
import { harperLinter } from './harper-node';
import type { PlainLint } from './harper-pool';

interface Freeable { free?: () => void }
interface RawSuggestion extends Freeable { kind(): number; get_replacement_text(): string }
interface RawLint extends Freeable {
  lint_kind(): string;
  span(): { start: number; end: number } & Freeable;
  message(): string;
  suggestions(): RawSuggestion[];
}

function plain(l: RawLint): PlainLint {
  const span = l.span();
  const out: PlainLint = {
    kind: l.lint_kind(),
    start: span.start,
    end: span.end,
    message: l.message(),
    suggestions: l.suggestions().map((s) => {
      const p = { kind: s.kind(), text: s.get_replacement_text() };
      s.free?.();
      return p;
    }),
  };
  span.free?.();
  l.free?.();
  return out;
}

/**
 * Linted once before the worker says it is ready: the first lints run slower until V8 has optimised
 * the WebAssembly (measured 2026-12-04 on Alpine: 3 s for the first 5000 characters of unknown words,
 * under 1 s later), so the first user's check should not pay for it.
 */
const WARM_UP = 'Their going to the market tomorow and he dont know what to buy for the the party, so I realy think we should of asked first. '.repeat(8);

const port = parentPort;
if (port) {
  harperLinter()()
    .then(async (linter) => {
      (await linter.lint(WARM_UP)).forEach((l) => plain(l as unknown as RawLint));
      return linter;
    })
    .then((linter) => {
      port.on('message', (msg: { id: number; text: string }) => {
        linter
          .lint(msg.text)
          .then((lints) => port.postMessage({ id: msg.id, lints: (lints as unknown as RawLint[]).map(plain) }))
          .catch((err: Error) => port.postMessage({ id: msg.id, error: err?.message ?? 'lint failed' }));
      });
      port.postMessage({ ready: true });
    })
    .catch((err: Error) => port.postMessage({ loadError: err?.message ?? 'load failed' }));
}
