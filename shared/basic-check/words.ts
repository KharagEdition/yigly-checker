// The romanized Tibetan, Himalayan and Nepali words that English text contains (names, places, foods,
// terms), for Harper's dictionary. Data: himalayan-words.json. Pure logic, no other imports.
import list from "./himalayan-words.json";

/**
 * Every listed word, plus its possessive for capitalised words (Nima's, Lhasa's): Harper does not
 * treat "Nima's" as known when only "Nima" is. Both the straight and the curly apostrophe. No
 * duplicates, in list order.
 */
export function himalayanWords(): string[] {
  const out = new Set<string>();
  for (const w of [...list.given_names, ...list.places, ...list.terms, ...list.foods]) {
    out.add(w);
    if (/^[A-Z]/.test(w)) {
      out.add(`${w}'s`);
      out.add(`${w}\u2019s`);
    }
  }
  return [...out];
}
