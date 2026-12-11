// Where a visit came from: a search engine, an AI assistant, a social site, a campaign link, another
// website, or nowhere we can tell ("direct"). Sent once per session with app_opened (analytics.ts),
// so the dashboard can show which pages search traffic lands on and what it does next.
//
// Privacy: only the referring site's host name, cleaned utm_* labels and the landing page's path are
// kept. Never the referrer's path or query (they can hold a search phrase or a private address),
// and never this page's query string.

export type VisitChannel = "search" | "ai" | "social" | "campaign" | "referral" | "direct";

export interface VisitSource {
  channel: VisitChannel;
  /** A host name ("google.com"), a utm_source label, or "direct". */
  source: string;
  medium?: string;
  campaign?: string;
  /** Path of the first page of the visit, without the query string. */
  landing: string;
}

/** This site's own hosts: a click from one of them is not a new source. */
const OWN_HOSTS = ["yigly.app", "yiglychecker.kharagedition.com", "localhost", "127.0.0.1"];

// Checked before search engines: gemini.google.com and copilot.microsoft.com are assistants.
const AI_HOSTS = ["chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com", "chat.deepseek.com", "you.com", "phind.com"];
const SEARCH_HOSTS = ["bing.com", "duckduckgo.com", "baidu.com", "ecosia.org", "search.brave.com", "startpage.com", "sogou.com", "naver.com"];
/** Search engines with one host per country: google.co.in, yahoo.co.jp, yandex.ru. */
const SEARCH_NAMES = ["google", "yahoo", "yandex"];
const SOCIAL_HOSTS = ["facebook.com", "instagram.com", "t.co", "x.com", "twitter.com", "youtube.com", "reddit.com", "linkedin.com", "lnkd.in", "whatsapp.com", "wa.me", "t.me", "telegram.org", "threads.net", "tiktok.com", "weixin.qq.com", "pinterest.com"];

const MAX_LABEL = 60;

/** A utm_* value as a short label: lower case, letters, digits, ".", "_" and "-" only. */
function label(value: string | null): string | undefined {
  if (!value) return undefined;
  const clean = value.toLowerCase().replace(/[^a-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, MAX_LABEL);
  return clean || undefined;
}

/** True when `host` is `domain` or one of its subdomains. */
function isOn(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * True for "google.com", "www.google.co.in" and "search.yahoo.co.jp": `name` is followed only by a
 * public suffix of one or two short labels. Not for "google.example.org" or an app's package name.
 */
function hasName(host: string, name: string): boolean {
  const labels = host.split(".");
  const i = labels.lastIndexOf(name);
  const suffix = labels.slice(i + 1);
  return i >= 0 && suffix.length >= 1 && suffix.length <= 2 && suffix.every((l) => l.length <= 3);
}

/** The referrer's host without "www." and whether it is a website, or null when there is none. */
function referrerHost(referrer: string): { host: string; web: boolean } | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    const host = url.hostname.toLowerCase().replace(/^www\./, "").slice(0, MAX_LABEL);
    // android-app://com.example.app: the "host" is an app's package name, not a website.
    return host ? { host, web: url.protocol === "https:" || url.protocol === "http:" } : null;
  } catch {
    return null;
  }
}

/**
 * The source of a visit that starts on `pageUrl` with the browser's `referrer`.
 * A utm_source label wins over the referrer: it is what the link's author said the visit is.
 */
export function visitSource(pageUrl: string, referrer: string): VisitSource {
  let path = "/";
  let params = new URLSearchParams();
  try {
    const url = new URL(pageUrl);
    path = url.pathname;
    params = url.searchParams;
  } catch {
    /* keep the defaults */
  }
  const landing = path.slice(0, MAX_LABEL);

  const utmSource = label(params.get("utm_source"));
  if (utmSource) {
    return { channel: "campaign", source: utmSource, medium: label(params.get("utm_medium")), campaign: label(params.get("utm_campaign")), landing };
  }

  const from = referrerHost(referrer);
  if (!from) return { channel: "direct", source: "direct", landing };
  const { host, web } = from;
  if (!web) return { channel: "referral", source: host, landing };
  if (OWN_HOSTS.some((own) => isOn(host, own))) return { channel: "direct", source: "direct", landing };
  if (AI_HOSTS.some((d) => isOn(host, d))) return { channel: "ai", source: host, landing };
  if (SEARCH_HOSTS.some((d) => isOn(host, d)) || SEARCH_NAMES.some((n) => hasName(host, n))) return { channel: "search", source: host, landing };
  if (SOCIAL_HOSTS.some((d) => isOn(host, d))) return { channel: "social", source: host, landing };
  return { channel: "referral", source: host, landing };
}

/** The visit's source as flat event props (analytics.ts); empty labels are left out. */
export function visitSourceProps(s: VisitSource): Record<string, string> {
  const props: Record<string, string> = { channel: s.channel, source: s.source, landing: s.landing };
  if (s.medium) props.medium = s.medium;
  if (s.campaign) props.campaign = s.campaign;
  return props;
}
