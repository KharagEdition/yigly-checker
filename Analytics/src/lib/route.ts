/**
 * Hash routes: `#/funnel?platform=android`. Hash routing needs no server rewrites and keeps filter
 * state in the URL, so a staff member can paste a link to exactly what they see.
 */

export const SCREENS = [
  { id: "overview", label: "Overview" },
  { id: "funnel", label: "Funnel" },
  { id: "sources", label: "Where visitors come from" },
  { id: "retention", label: "Retention & churn" },
  { id: "users", label: "Users" },
  { id: "rules", label: "Rules vs AI" },
  { id: "where", label: "Who & where" },
  { id: "bots", label: "Bots & abuse" },
  { id: "usage", label: "Usage & cost" },
  { id: "errors", label: "Errors" },
  { id: "speed", label: "Speed" },
  { id: "providers", label: "AI providers" },
  { id: "waiting", label: "Waiting & after" },
  { id: "payments", label: "Payments" },
] as const;

export type ScreenId = (typeof SCREENS)[number]["id"];

export interface Route {
  screen: ScreenId;
  /** Path segments after the screen, e.g. a uid on `#/users/<uid>`. */
  rest: string[];
  params: Record<string, string>;
}

const IDS = new Set<string>(SCREENS.map((s) => s.id));

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  const [path = "", query = ""] = raw.split("?", 2);
  const [first = "", ...rest] = path.split("/").filter(Boolean).map(safeDecode);
  const screen = (IDS.has(first) ? first : "overview") as ScreenId;
  const params: Record<string, string> = {};
  new URLSearchParams(query).forEach((v, k) => {
    if (v !== "") params[k] = v;
  });
  return { screen, rest: IDS.has(first) ? rest : [], params };
}

export function toHash(screen: ScreenId, params: Record<string, string | undefined> = {}, rest: string[] = []): string {
  const qs = new URLSearchParams();
  for (const k of Object.keys(params).sort()) {
    const v = params[k];
    if (v) qs.set(k, v);
  }
  const path = [screen, ...rest.map(encodeURIComponent)].join("/");
  const s = qs.toString();
  return `#/${path}${s ? `?${s}` : ""}`;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
