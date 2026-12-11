// ============================================
// Product analytics: a small queue of events sent to POST /v1/events.
// Same behaviour on web, Android and iOS: docs/design/FEEDBACK-AND-TRACKING.md, Part 2.
//
// track() only queues. The queue is sent when 20 events are waiting, every 10 seconds,
// and when the tab is hidden (fetch with keepalive, so it survives closing the tab).
// A failed batch is retried once, then dropped. Nothing here ever throws or waits.
//
// Consent: nothing is sent until we know who is here. Signed in, events wait for the profile and
// go only when its analytics switch is on (off by default under 18). Signed out, they go unless
// the browser sends Global Privacy Control. The anonId belongs to one identity: it is replaced on
// sign-in, sign-out and a change of account, and deleted (with the session) when consent is off.
//
// Never put the user's text in props: names, ids, counts, lengths, languages, choices only.
// ============================================

import { API_BASE_URL } from "./config";
import { getAccessToken } from "./auth";
import type { ClientEvent, ClientEventName, EventBatch, EventProps } from "./api-types";
import { visitSource, visitSourceProps } from "./visit-source";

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

/** Who the events belong to: "out" when signed out, else "in:<uid>". */
type Identity = string;
let memoryAnon: { id: string; who: Identity } | null = null;

/**
 * Random id for this browser and identity. A different identity (sign-in, sign-out, another
 * account) gets a new id, so anonymous browsing can't be joined to the account.
 */
function anonIdFor(who: Identity): string {
  let a = memoryAnon;
  try {
    const raw = localStorage.getItem(ANON_KEY);
    // Older builds stored a bare id kept for good: not JSON, so it is replaced.
    const parsed = raw ? JSON.parse(raw) : null;
    a = parsed && typeof parsed.id === "string" && typeof parsed.who === "string" ? parsed : null;
  } catch {
    /* storage unavailable or an old value: memory only / replaced */
  }
  if (!a || a.who !== who) a = { id: uuid(), who };
  memoryAnon = a;
  try {
    localStorage.setItem(ANON_KEY, JSON.stringify(a));
  } catch {
    /* fine */
  }
  return a.id;
}

/** Forget the anonId and the session (consent off, or a new identity). */
function forgetIds() {
  memoryAnon = null;
  memorySession = null;
  try {
    localStorage.removeItem(ANON_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* fine */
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

// ---------- consent ----------

/** undefined = sign-in state not known yet. */
let identity: Identity | undefined;
/** The signed-in user's analytics consent; null = profile not loaded yet. */
let userConsent: boolean | null = null;

type Gate = "on" | "off" | "pending";

function privacySignal(): boolean {
  return typeof navigator !== "undefined" && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

function gate(): Gate {
  if (identity === undefined) return "pending";
  if (identity === "out") return privacySignal() ? "off" : "on";
  return userConsent === null ? "pending" : userConsent ? "on" : "off";
}

/** Apply the gate: "off" drops what is queued and the ids; "on" sends what waited. */
function applyGate() {
  const g = gate();
  if (g === "off") {
    queue = [];
    forgetIds();
  } else if (g === "on" && queue.length) {
    flush();
  }
}

/**
 * Who is signed in: a uid, or null when signed out. A change sends what the old identity queued
 * (without the new token) and starts new ids.
 */
export function setAnalyticsUser(uid: string | null): void {
  const next: Identity = uid ? `in:${uid}` : "out";
  if (next === identity) return;
  if (identity !== undefined) {
    if (gate() === "on") flush(false, identity);
    else queue = [];
    forgetIds();
  }
  identity = next;
  userConsent = null;
  applyGate();
}

/** The signed-in user's analytics consent from the profile; null = not known (yet). */
export function setAnalyticsConsent(allowed: boolean | null): void {
  userConsent = allowed;
  applyGate();
}

/** Whether a profile allows analytics: its switch, which is off by default under 18. */
export function analyticsAllowed(profile: { ageGroup?: string; consent?: { analytics?: boolean } }): boolean {
  const c = profile.consent?.analytics;
  if (c === false) return false;
  if (profile.ageGroup === "under_18") return c === true;
  return true;
}

/** The anonId to attach to feedback: none unless analytics is on. */
export function getAnonId(): string | undefined {
  return gate() === "on" && identity ? anonIdFor(identity) : undefined;
}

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
  if (typeof window === "undefined" || gate() === "off") return;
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
  if (gate() === "off") return;
  sessionId();
  // A new visit also says where it came from (visit-source.ts): search, AI assistant, social,
  // campaign link, another site or direct. Later page loads of the same session do not.
  const source =
    sessionStartedHere && typeof window !== "undefined" ? visitSourceProps(visitSource(window.location.href, document.referrer)) : {};
  track("app_opened", { cold_start: sessionStartedHere, ...source });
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

async function post(batch: EventBatch, keepalive: boolean, withToken: boolean): Promise<boolean> {
  const token = withToken ? getAccessToken() : null;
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

/**
 * Send everything queued, 50 events per request, when consent allows. `leaving` = the tab is
 * being hidden or closed. `who` = the identity the events belong to (default: the current one).
 */
export function flush(leaving = false, who: Identity | undefined = identity): void {
  if (!queue.length || typeof window === "undefined" || who === undefined) return;
  if (who === identity && gate() !== "on") return;
  try {
    const events = queue;
    queue = [];
    // Only the current signed-in identity's events carry its token: never signed-out events
    // sent just after sign-in, nor another account's.
    const withToken = who !== "out" && who === identity;
    const base = { platform: "web" as const, anonId: anonIdFor(who), sessionId: sessionId(), appVersion: APP_VERSION, ...device() };
    for (let i = 0; i < events.length; i += MAX_BATCH) {
      const batch: EventBatch = { ...base, events: events.slice(i, i + MAX_BATCH) };
      post(batch, leaving, withToken).then((ok) => {
        if (!ok && !leaving) post(batch, false, withToken); // one retry, then drop
      });
    }
  } catch {
    /* dropped */
  }
}
