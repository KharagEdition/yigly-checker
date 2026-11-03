// ============================================
// Product analytics: a small queue of events sent to POST /v1/events.
// Same behaviour on web, Android and iOS: docs/design/FEEDBACK-AND-TRACKING.md, Part 2.
//
// track() only queues. The queue is sent when 20 events are waiting, every 10 seconds,
// and when the tab is hidden (fetch with keepalive, so it survives closing the tab).
// A failed batch is retried once, then dropped. Nothing here ever throws or waits.
//
// Never put the user's text in props: names, ids, counts, lengths, languages, choices only.
// ============================================

import { API_BASE_URL } from "./config";
import { getAccessToken } from "./auth";
import type { ClientEvent, ClientEventName, EventBatch, EventProps } from "./api-types";

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0";

const ANON_KEY = "yigly.anonId";
const SESSION_KEY = "yigly.session";
const SESSION_IDLE_MS = 30 * 60 * 1000;
const FLUSH_AT = 20;
const FLUSH_EVERY_MS = 10_000;
const MAX_BATCH = 50;
const MAX_QUEUE = 500;
/** The server's limits for props (events.schema.ts). */
const MAX_PROPS = 20;
const MAX_PROP_KEY = 40;
const MAX_PROP_VALUE = 200;
const MAX_SCREEN = 60;

// ---------- ids ----------

/** UUID v4 (crypto.randomUUID needs a secure context; fall back to getRandomValues). */
export function uuid(): string {
  const c = typeof crypto !== "undefined" ? crypto : undefined;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

let memoryAnonId: string | null = null;

/** Random id for this browser, kept for good (across sign-in and sign-out). */
export function getAnonId(): string {
  try {
    let id = localStorage.getItem(ANON_KEY);
    if (!id) {
      id = uuid();
      localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    return (memoryAnonId ??= uuid());
  }
}

let memorySession: { id: string; last: number } | null = null;
/** True when the current session was started by this page load (for app_opened's cold_start). */
let sessionStartedHere = false;

/** The session id: new after 30 minutes without events. Shared by tabs and kept across reloads. */
function sessionId(now = Date.now()): string {
  let s = memorySession;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) s = JSON.parse(raw);
  } catch {
    /* storage unavailable: memory only */
  }
  if (!s || typeof s.id !== "string" || now - s.last > SESSION_IDLE_MS) {
    s = { id: uuid(), last: now };
    sessionStartedHere = true;
  } else {
    s = { id: s.id, last: now };
  }
  memorySession = s;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* fine */
  }
  return s.id;
}

/** "bo" when the text has Tibetan in it, else "en" — for language props, never the text itself. */
export function languageOf(text: string): "bo" | "en" {
  return /[\u0F00-\u0FFF]/.test(text) ? "bo" : "en";
}

// ---------- device ----------

function device(): { osVersion?: string; deviceModel?: string; locale?: string } {
  if (typeof navigator === "undefined") return {};
  const ua = navigator.userAgent;
  const os =
    /Android ([\d.]+)/.exec(ua)?.[0] ??
    (/(iPhone|iPad|iPod).*? OS ([\d_]+)/.exec(ua) ? `iOS ${/OS ([\d_]+)/.exec(ua)![1].replace(/_/g, ".")}` : null) ??
    (/Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : null);
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const form = /iPad|Tablet/.test(ua) ? "tablet" : /Mobi|Android|iPhone/.test(ua) ? "mobile" : "desktop";
  return {
    osVersion: os?.slice(0, 30),
    // The browser and form factor; websites can't see the device model.
    deviceModel: `${browser} ${form}`,
    locale: navigator.language?.slice(0, 15),
  };
}

// ---------- queue ----------

let queue: ClientEvent[] = [];
let currentScreen: string | undefined;
let started = false;

/** The screen events default to (set on each page view). */
export function setScreen(screen: string) {
  currentScreen = screen.slice(0, MAX_SCREEN);
}

export function getScreen(): string | undefined {
  return currentScreen;
}

function cleanProps(props?: EventProps): ClientEvent["props"] {
  if (!props) return undefined;
  const out: NonNullable<ClientEvent["props"]> = {};
  let n = 0;
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || n >= MAX_PROPS) continue;
    out[k.slice(0, MAX_PROP_KEY)] = typeof v === "string" ? v.slice(0, MAX_PROP_VALUE) : typeof v === "number" && !Number.isFinite(v) ? null : v;
    n++;
  }
  return n ? out : undefined;
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  setInterval(() => flush(), FLUSH_EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush(true);
  });
  // Safari doesn't always fire visibilitychange when the page is closed.
  window.addEventListener("pagehide", () => flush(true));
}

/** Queue an event. Never throws, never waits. */
export function track(event: ClientEventName, props?: EventProps, screen?: string): void {
  if (typeof window === "undefined") return;
  try {
    start();
    const s = (screen ?? currentScreen)?.slice(0, MAX_SCREEN);
    queue.push({ event, ts: new Date().toISOString(), eventId: uuid(), ...(s ? { screen: s } : {}), ...(props ? { props: cleanProps(props) } : {}) });
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    if (queue.length >= FLUSH_AT) flush();
  } catch {
    /* analytics must never break the page */
  }
}

/** Starts the session and reports app_opened; cold_start = a new session began with this load. */
export function trackAppOpened(): void {
  sessionId();
  track("app_opened", { cold_start: sessionStartedHere });
}

// ---------- paywall ----------

const PAYWALL_KEY = "yigly.paywallTrigger";

/** Before a link to the plans: why the user is going there (limit / menu / feature). */
export function markPaywallTrigger(trigger: "limit" | "menu" | "feature"): void {
  try {
    sessionStorage.setItem(PAYWALL_KEY, trigger);
  } catch {
    /* fine: reported as "landing" */
  }
}

/** The plans were shown: report paywall_viewed with the trigger set by the link that led here. */
export function trackPaywallViewed(): void {
  let trigger = "landing";
  try {
    trigger = sessionStorage.getItem(PAYWALL_KEY) || trigger;
    sessionStorage.removeItem(PAYWALL_KEY);
  } catch {
    /* fine */
  }
  track("paywall_viewed", { trigger });
}

async function post(batch: EventBatch, keepalive: boolean): Promise<boolean> {
  const token = getAccessToken();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(batch),
      keepalive,
    });
    // 4xx other than 429 won't get better on a retry.
    return res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429);
  } catch {
    return false;
  }
}

/** Send everything queued, 50 events per request. `leaving` = the tab is being hidden or closed. */
export function flush(leaving = false): void {
  if (!queue.length || typeof window === "undefined") return;
  try {
    const events = queue;
    queue = [];
    const base = { platform: "web" as const, anonId: getAnonId(), sessionId: sessionId(), appVersion: APP_VERSION, ...device() };
    for (let i = 0; i < events.length; i += MAX_BATCH) {
      const batch: EventBatch = { ...base, events: events.slice(i, i + MAX_BATCH) };
      post(batch, leaving).then((ok) => {
        if (!ok && !leaving) post(batch, false); // one retry, then drop
      });
    }
  } catch {
    /* dropped */
  }
}
