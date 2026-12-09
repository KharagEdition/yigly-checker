import list from "./himalayan-words.json";
import open from "./himalayan-words-open.json";

/**
 * Words Harper should treat as real: Tibetan, Himalayan and Nepali names, places, foods and terms, and
 * everyday South Asian words English text uses (chai, roti, puja, kurta).
 * Two files: the list we wrote and checked by hand, and a larger one gathered from open data
 * (Wikidata, GeoNames; see README). Capitalised words also get their possessive, because Harper does
 * not accept "Nima's" just because "Nima" is known.
 */
export function himalayanWords(): string[] {
  const out = new Set<string>();
  const all = [...list.given_names, ...list.places, ...list.terms, ...list.foods, ...list.everyday, ...open.names_open, ...open.places_open];
  for (const w of all) {
    out.add(w);
    if (/^[A-Z]/.test(w)) {
      out.add(`${w}'s`);
      out.add(`${w}\u2019s`);
    }
  }
  return [...out];
}
