// Every way to use Yigly Checker, for /download. A version is "live" only when there is somewhere to
// get it: the iPhone app once NEXT_PUBLIC_APP_STORE_URL is an https link, the Windows app once the
// deploy sets its installer, the browser extension once NEXT_PUBLIC_CHROME_EXTENSION_URL is set.
// Until then it says "coming soon" by itself, with no code change.

import type { MessageKey } from "@/lib/i18n";

export type AppId = "web" | "android" | "windows" | "iphone" | "mac" | "extension";

export interface AppChannel {
  id: AppId;
  live: boolean;
  /** Where the button goes (empty when not live). */
  href: string;
  /** Opens a store or another site; "download" for a file this site serves. */
  link: "internal" | "external" | "download";
  name: MessageKey;
  body: MessageKey;
  cta: MessageKey;
  /** A page about this version on this site. */
  more?: { href: string; label: MessageKey };
}

export interface ChannelConfig {
  playStoreUrl: string;
  appStoreUrl: string;
  windowsDownloadUrl: string;
  chromeExtensionUrl: string;
}

const isHttps = (url: string) => url.startsWith("https://");

export function appChannels(c: ChannelConfig): AppChannel[] {
  const iphoneLive = isHttps(c.appStoreUrl);
  const extensionLive = isHttps(c.chromeExtensionUrl);
  const windowsLive = Boolean(c.windowsDownloadUrl);
  return [
    { id: "web", live: true, href: "/writing", link: "internal", name: "apps.web.name", body: "apps.web.body", cta: "tool.openEditor" },
    {
      id: "android",
      live: true,
      href: c.playStoreUrl,
      link: "external",
      name: "apps.android.name",
      body: "apps.android.body",
      cta: "tool.getOnPlay",
      more: { href: "/tibetan-keyboard-android", label: "apps.keyboardLink" },
    },
    {
      id: "windows",
      live: windowsLive,
      href: windowsLive ? c.windowsDownloadUrl : "",
      link: c.windowsDownloadUrl.startsWith("/") ? "download" : "external",
      name: "apps.windows.name",
      body: "apps.windows.body",
      cta: "desktop.download",
    },
    {
      id: "iphone",
      live: iphoneLive,
      href: iphoneLive ? c.appStoreUrl : "",
      link: "external",
      name: "apps.iphone.name",
      body: "apps.iphone.body",
      cta: "kb.getOnAppStore",
      more: { href: "/tibetan-keyboard-iphone", label: "apps.keyboardLink" },
    },
    { id: "mac", live: false, href: "", link: "external", name: "apps.mac.name", body: "apps.mac.body", cta: "desktop.download" },
    {
      id: "extension",
      live: extensionLive,
      href: extensionLive ? c.chromeExtensionUrl : "",
      link: "external",
      name: "apps.extension.name",
      body: "apps.extension.body",
      cta: "apps.extension.cta",
    },
  ];
}
