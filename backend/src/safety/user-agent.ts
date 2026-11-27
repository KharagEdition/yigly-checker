/**
 * The family of a User-Agent string ("chrome", "android_app", "curl", …): enough to tell browsers,
 * our apps and scripts apart in analytics without keeping the full string there (the full string
 * goes to the safety tables only). No dependency: a short ordered list of patterns.
 */
const FAMILIES: Array<[RegExp, string]> = [
  // Our own clients and their HTTP stacks
  [/okhttp/i, 'android_app'],
  [/CFNetwork|Darwin\//, 'ios_app'],
  [/Tauri|YiglyDesktop/i, 'desktop_app'],
  // Scripts and tools
  [/^curl\//i, 'curl'],
  [/^Wget\//i, 'wget'],
  [/python-requests|python-urllib|aiohttp|httpx/i, 'python'],
  [/^node-fetch|^axios|^undici|^node$/i, 'node'],
  [/^Go-http-client/i, 'go'],
  [/^Java\/|Apache-HttpClient/i, 'java'],
  [/PostmanRuntime/i, 'postman'],
  [/insomnia/i, 'insomnia'],
  [/HeadlessChrome|Puppeteer|Playwright/i, 'headless_browser'],
  [/bot\b|crawler|spider|slurp/i, 'bot'],
  // Browsers (order matters: Edge and Opera also say Chrome; Chrome also says Safari)
  [/Edg(e|A|iOS)?\//, 'edge'],
  [/OPR\/|Opera/, 'opera'],
  [/SamsungBrowser/, 'samsung'],
  [/Firefox\/|FxiOS/, 'firefox'],
  [/Chrome\/|CriOS/, 'chrome'],
  [/Safari\//, 'safari'],
];

export function userAgentFamily(ua: string | undefined | null): string | null {
  if (!ua) return null;
  for (const [re, family] of FAMILIES) if (re.test(ua)) return family;
  return 'other';
}
