// ============================================
// Checks one area's Tibetan dictionary against its English one (used by messages.test.ts).
// TypeScript already rejects a missing key at build time; this also catches what types cannot:
// an empty value, a lost {placeholder}, or an English sentence pasted in as the "Tibetan".
// ============================================

const TIBETAN = /[ༀ-࿿]/;
const PLACEHOLDER = /\{(\w+)\}/g;

const placeholders = (s: string) => [...s.matchAll(PLACEHOLDER)].map((m) => m[1]).sort().join(",");

/**
 * Problems with `bo` compared with `en`, one line each; [] when it is complete.
 * `englishOk` lists keys allowed to stay in Latin script or empty (brand and plan names, word-order
 * halves, keys waiting for a native translator). Every other value must contain Tibetan script.
 */
export function localeProblems(
  en: Record<string, string>,
  bo: Record<string, string | undefined>,
  englishOk: ReadonlySet<string> = new Set(),
): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(en)) {
    const value = bo[key];
    if (value === undefined) {
      problems.push(`missing: ${key}`);
      continue;
    }
    if (!value.trim() && !englishOk.has(key)) problems.push(`empty: ${key}`);
    if (placeholders(value) !== placeholders(en[key])) problems.push(`placeholders differ: ${key}`);
    const text = value.replace(PLACEHOLDER, "");
    const latinOnly = /[A-Za-z]{3,}/.test(text) && !TIBETAN.test(text);
    if (latinOnly && !englishOk.has(key)) problems.push(`not Tibetan: ${key} = ${JSON.stringify(value)}`);
  }
  for (const key of Object.keys(bo)) if (!(key in en)) problems.push(`unknown: ${key}`);
  return problems;
}
