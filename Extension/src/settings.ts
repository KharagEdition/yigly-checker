// User settings (plan §4 steps 7–8, §7.5): pause, sites turned off, "Check while I type", UI
// language, the translate-to language and how the selection popup closes. One object in storage.local; content scripts read it and
// follow changes live. No tokens and no user text are ever stored here.

export type UiLang = "auto" | "en" | "bo";

export interface Settings {
  /** "Pause Yigly": off everywhere until turned back on. */
  paused: boolean;
  /** "Check while I type" (plan decision 3: off by default). */
  autoCheck: boolean;
  /**
   * "Basic English check on this device": grammar rules that run inside the extension (Harper),
   * with no network call and no words from the plan. On by default: the text never leaves the browser.
   */
  basicCheck: boolean;
  /** Hosts the user turned off ("Off on this site"); a host also covers its subdomains. */
  offSites: string[];
  uiLang: UiLang;
  /** Translate tab's language; null = Tibetan text → English, anything else → Tibetan. */
  translateTo: string | null;
  /**
   * Selection assist: also close the popup on a click outside it and the selection (off by
   * default: only ✕ and Escape close it). docs/engineering/SELECTION-ASSIST.md §1.2 rule 5.
   */
  closeSelectionPopupOnOutsideClick: boolean;
}

export const SETTINGS_KEY = "settings";
export const MAX_OFF_SITES = 500;

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  paused: false,
  autoCheck: false,
  basicCheck: true,
  offSites: [],
  uiLang: "auto",
  translateTo: null,
  closeSelectionPopupOnOutsideClick: false,
}) as Settings;

/** Translate targets offered (Desktop's chips; codes the backend accepts). */
export const TRANSLATE_LANGS = ["en", "bo", "zh", "hi", "ne", "dz"] as const;

const HOST = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/**
 * A host from what the user typed or the page's address: "https://Mail.Google.com/x" →
 * "mail.google.com". A leading "www." is dropped so the switch covers the whole site.
 * Returns null for anything that is not a plain host name.
 */
export function normalizeHost(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) {
    try {
      s = new URL(s).hostname;
    } catch {
      return null;
    }
  } else {
    s = (s.split(/[/?#]/, 1)[0] ?? "").replace(/:\d+$/, "");
  }
  s = s.replace(/\.$/, "").replace(/^www\./, "");
  if (s.startsWith("[") || /^\d+(\.\d+){3}$/.test(s)) return s.length <= 253 ? s : null; // IP hosts as they are
  return HOST.test(s) ? s : null;
}

/** Reads stored settings, keeping only valid values. */
export function parseSettings(raw: unknown): Settings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const offSites: string[] = [];
  if (Array.isArray(r.offSites)) {
    for (const v of r.offSites) {
      const h = typeof v === "string" ? normalizeHost(v) : null;
      if (h && !offSites.includes(h)) offSites.push(h);
      if (offSites.length >= MAX_OFF_SITES) break;
    }
  }
  return {
    paused: r.paused === true,
    autoCheck: r.autoCheck === true,
    basicCheck: r.basicCheck !== false,
    offSites,
    uiLang: r.uiLang === "en" || r.uiLang === "bo" ? r.uiLang : "auto",
    translateTo: typeof r.translateTo === "string" && (TRANSLATE_LANGS as readonly string[]).includes(r.translateTo) ? r.translateTo : null,
    closeSelectionPopupOnOutsideClick: r.closeSelectionPopupOnOutsideClick === true,
  };
}

/** True when the user turned this host off (directly or through a parent domain). */
export function hostOff(s: Settings, rawHost: string): boolean {
  const host = normalizeHost(rawHost);
  if (!host) return false;
  return s.offSites.some((o) => host === o || host.endsWith(`.${o}`));
}

/** The settings with this host turned off (`off`) or back on. */
export function withSite(s: Settings, rawHost: string, off: boolean): Settings {
  const host = normalizeHost(rawHost);
  if (!host) return s;
  if (off) {
    if (s.offSites.includes(host)) return s;
    return { ...s, offSites: [...s.offSites, host].slice(-MAX_OFF_SITES) };
  }
  // Turning a site back on also removes parent entries that cover it ("google.com" for mail.google.com).
  return { ...s, offSites: s.offSites.filter((o) => !(host === o || host.endsWith(`.${o}`))) };
}

interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
interface ChangedLike {
  addListener(cb: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void;
  removeListener(cb: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void;
}

export interface SettingsStore {
  get(): Promise<Settings>;
  update(change: (s: Settings) => Settings): Promise<Settings>;
  /** Calls `cb` with the new settings whenever they change anywhere; returns the unsubscribe. */
  watch(cb: (s: Settings) => void): () => void;
}

export function createSettingsStore(area: StorageAreaLike, changed: ChangedLike, areaName = "local"): SettingsStore {
  const get = async () => parseSettings((await area.get(SETTINGS_KEY))[SETTINGS_KEY]);
  return {
    get,
    async update(change) {
      const next = parseSettings(change(await get()));
      await area.set({ [SETTINGS_KEY]: next });
      return next;
    },
    watch(cb) {
      const listener = (changes: Record<string, { newValue?: unknown }>, name: string) => {
        if (name === areaName && SETTINGS_KEY in changes) cb(parseSettings(changes[SETTINGS_KEY].newValue));
      };
      changed.addListener(listener);
      return () => changed.removeListener(listener);
    },
  };
}
