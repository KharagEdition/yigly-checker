/**
 * User text goes into prompts between <<< and >>> fences, declared to be content. A text that
 * contains a fence itself could close it early and put its own words outside, where they read as
 * instructions. fenceSafe swaps the fence marks inside user text for look-alike guillemets, so the
 * fence can only be closed by us. Nothing else in the text changes.
 */
export function fenceSafe(text: string): string {
  return text.replace(/<{3,}/g, (m) => '‹'.repeat(m.length)).replace(/>{3,}/g, (m) => '›'.repeat(m.length));
}
