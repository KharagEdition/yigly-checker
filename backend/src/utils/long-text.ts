/**
 * Long texts: send a grammar check or a translation to the model in pieces, in parallel, and put the answers
 * back together (timeout plan Step 3; measurements and decisions: backend/docs/LONG-TEXT-CHUNKING.md).
 *
 * Why: the model's answer time grows with the length of its answer (it writes the whole corrected text or the
 * whole translation back), about 150 tokens a second. Pieces run side by side, so a long text takes about as
 * long as its slowest piece. Each piece is cut at a paragraph or sentence end (utils/text-chunks.ts) and is
 * answered on its own: grammar and translation errors are almost always inside one sentence.
 *
 * Every piece goes through the same service path as a whole text (executeAiCall: model chain, hedging, timeouts,
 * the response cache keyed by the piece), so nothing about models or providers changes here. Words are charged
 * once for the whole request, before any of this (word-quota.middleware.ts).
 *
 * Switched by AI_LONG_TEXT_CHUNKING_ENABLED (off by default) and AI_LONG_TEXT_CONCURRENCY.
 */

import { env } from '../config/env';
import { requestTimings } from '../analytics/request-timings';
import { splitIntoChunks, chunkEdges, mapWithLimit, textUnits, type TextChunk } from './text-chunks';

export type ChunkTask = 'grammar' | 'translation';

/**
 * Piece size per task and language, in units: English words or Tibetan syllables (utils/text-chunks.ts).
 * Chosen from the benchmark (backend/docs/LONG-TEXT-CHUNKING.md §4): the size whose answer comes back in about
 * 2–3 s on today's first model, so a text of any length is answered in about that, plus a second wave when there
 * are more pieces than AI_LONG_TEXT_CONCURRENCY.
 *
 * `source` is the language of the text sent; for translation `target` decides the answer's length.
 */
export interface ChunkSize {
  /** Aim for pieces of at most this many units. */
  target: number;
  /** Only texts longer than this are split (shorter ones would make one or two small pieces for no gain). */
  splitAbove: number;
}

export const CHUNK_SIZES = {
  grammar: {
    // 300 words: first piece in ~2.3 s; 2,000 words in 5.4 s at 4 at a time (whole: 15.1 s).
    en: { target: 300, splitAbove: 375 },
    // 100 syllables (~4.4 output tokens each): first piece in ~2 s. One call can return at most ~900 syllables
    // (the 4,096-token cap), so long Tibetan checks need pieces to finish at all. But pieces scored lower than the
    // whole text on the Tibetan set (0.70-0.72 vs 0.775, §4.3), so only texts that are slow or at risk of the cap
    // whole (over 600 syllables, ~14 s) are split until a native review says pieces are fine (then: 125).
    bo: { target: 100, splitAbove: 600 },
  },
  translation: {
    // English → Tibetan writes ~4.3 tokens per English word: 150 words, first piece in ~2.2 s.
    'en>bo': { target: 150, splitAbove: 200 },
    // Tibetan → English writes short English; larger pieces keep more context (chrF rises with length).
    // 400 syllables: first piece in ~3 s.
    'bo>en': { target: 400, splitAbove: 500 },
    // Any other pair, by the source text's units (not measured; English-like output).
    other: { target: 300, splitAbove: 375 },
  },
} as const;

/** The piece size for a request, or null when the text is sent whole (feature off, or short enough). */
export function chunkSizeFor(task: ChunkTask, text: string, source: string, target?: string): ChunkSize | null {
  if (!env.AI_LONG_TEXT_CHUNKING_ENABLED) return null;
  let size: ChunkSize;
  if (task === 'grammar') {
    size = source === 'bo' ? CHUNK_SIZES.grammar.bo : CHUNK_SIZES.grammar.en;
  } else {
    const pair = `${source}>${target}`;
    size = pair === 'en>bo' ? CHUNK_SIZES.translation['en>bo'] : pair === 'bo>en' ? CHUNK_SIZES.translation['bo>en'] : CHUNK_SIZES.translation.other;
  }
  return textUnits(text) > size.splitAbove ? size : null;
}

/** How many pieces of one request run at once: AI_LONG_TEXT_CONCURRENCY, 1 to 8 (the global AI queue holds 10). */
export function chunkConcurrency(): number {
  const n = parseInt(env.AI_LONG_TEXT_CONCURRENCY, 10);
  return Number.isFinite(n) ? Math.min(8, Math.max(1, n)) : 4;
}

export interface PieceAnswer<R> {
  value: R;
  /** Answered from the response cache. */
  cached: boolean;
}

export interface ChunkedAnswer<R> {
  chunks: TextChunk[];
  /** One per chunk, in order: the answer, and the whitespace around the piece the model did not see. */
  pieces: Array<{ lead: string; trail: string; value: R; cached: boolean }>;
  cacheHits: number;
}

/**
 * Split `text`, ask `ask` for every piece (without its leading and trailing whitespace) with at most
 * chunkConcurrency() at once, and return the answers in order. Fails as soon as one piece fails: a piece
 * left unchecked would look like a piece with no mistakes. Notes the piece count, cache hits and the time of
 * the first answered piece on the request's analytics (numbers only).
 */
export async function askInPieces<R>(
  text: string,
  size: ChunkSize,
  requestId: string | undefined,
  ask: (piece: string, index: number) => Promise<PieceAnswer<R>>,
): Promise<ChunkedAnswer<R>> {
  const chunks = splitIntoChunks(text, { maxUnits: size.target });
  const pieces = await mapWithLimit(chunks, chunkConcurrency(), async (chunk, index) => {
    const { lead, core, trail } = chunkEdges(chunk.text);
    const answer = await ask(core, index);
    requestTimings.firstChunk(requestId);
    return { lead, trail, value: answer.value, cached: answer.cached };
  });
  const cacheHits = pieces.filter((p) => p.cached).length;
  requestTimings.chunks(requestId, chunks.length, cacheHits);
  return { chunks, pieces, cacheHits };
}

/**
 * The honorific register of a text made of pieces: the one all pieces agree on, 'mixed' when they name different
 * ones, 'unknown' when none says. Pieces that say 'unknown' (no clue in that piece) do not count.
 */
export function mergeRegisters(registers: readonly string[]): string {
  const known = [...new Set(registers.filter((r) => r && r !== 'unknown'))];
  if (known.length === 0) return 'unknown';
  if (known.length === 1) return known[0];
  return 'mixed';
}
