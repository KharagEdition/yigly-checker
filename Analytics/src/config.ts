/**
 * Build-time config from VITE_* env vars. Nothing here is secret: Firebase web config and the API
 * URL are public. The admin key (`X-Admin-Key`) never comes near this app.
 */

export type DataSource = "sample" | "api";

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export interface AppConfig {
  dataSource: DataSource;
  apiBaseUrl: string;
  firebase: FirebaseWebConfig | null;
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; problems: string[] };

type Env = Record<string, string | boolean | undefined>;

function str(env: Env, key: string): string {
  const v = env[key];
  return typeof v === "string" ? v.trim() : "";
}

/** API base URL: https, or http on localhost; no trailing slash, no path tricks. */
export function normaliseApiBase(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
  if (u.username || u.password || u.search || u.hash) return null;
  return (u.origin + u.pathname).replace(/\/+$/, "");
}

export function readConfig(env: Env): ConfigResult {
  const source = str(env, "VITE_DATA_SOURCE") || "api";
  if (source !== "sample" && source !== "api") {
    return { ok: false, problems: [`VITE_DATA_SOURCE must be "sample" or "api", not "${source}".`] };
  }
  if (source === "sample") {
    return { ok: true, config: { dataSource: "sample", apiBaseUrl: "", firebase: null } };
  }
  const problems: string[] = [];
  const apiBaseUrl = normaliseApiBase(str(env, "VITE_API_BASE_URL"));
  if (!apiBaseUrl) problems.push("VITE_API_BASE_URL must be an https URL (http only on localhost).");
  const firebase: FirebaseWebConfig = {
    apiKey: str(env, "VITE_FIREBASE_API_KEY"),
    authDomain: str(env, "VITE_FIREBASE_AUTH_DOMAIN"),
    projectId: str(env, "VITE_FIREBASE_PROJECT_ID"),
    appId: str(env, "VITE_FIREBASE_APP_ID"),
  };
  for (const [k, v] of Object.entries(firebase)) {
    if (!v) problems.push(`VITE_FIREBASE_${k.replace(/[A-Z]/g, (c) => "_" + c).toUpperCase()} is not set.`);
  }
  if (problems.length) return { ok: false, problems };
  return { ok: true, config: { dataSource: "api", apiBaseUrl: apiBaseUrl!, firebase } };
}
