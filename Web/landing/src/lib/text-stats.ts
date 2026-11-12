// ============================================
// Document statistics for the word-count menu.
//
// Reading and speaking times are estimates:
//   - English silent reading: about 238 words a minute (Brysbaert 2019, a meta-analysis of 190 studies).
//   - Speaking (presentations, audiobooks): about 150 words a minute.
//   - Tibetan has no published rate we know of; we treat about 1.7 syllables as one word
//     (a typical Tibetan word length) and use the same rates.
// ============================================

import { countWords, TIBETAN_CHAR } from "./words";

const READ_WPM = 238;
const SPEAK_WPM = 150;
const SYLLABLES_PER_WORD = 1.7;

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  tibetanSyllables: number;
  sentences: number;
  paragraphs: number;
  readingSeconds: number;
  speakingSeconds: number;
}

export function textStats(text: string): TextStats {
  const c = countWords(text);
  const trimmed = text.trim();
  const sentences = trimmed
    ? trimmed.split(/(?<=[.!?…])\s+|[།༎]+|\n+/).filter((s) => /[\p{L}\p{N}]/u.test(s) || TIBETAN_CHAR.test(s)).length
    : 0;
  const wordEquivalents = c.words + c.tibetanSyllables / SYLLABLES_PER_WORD;
  return {
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    words: c.words,
    tibetanSyllables: c.tibetanSyllables,
    sentences,
    paragraphs: trimmed ? trimmed.split(/\n{2,}/).filter((p) => p.trim()).length : 0,
    readingSeconds: Math.round((wordEquivalents / READ_WPM) * 60),
    speakingSeconds: Math.round((wordEquivalents / SPEAK_WPM) * 60),
  };
}

/** "45 sec", "3 min", "1 h 5 min". */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(seconds, seconds > 0 ? 1 : 0)} sec`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
