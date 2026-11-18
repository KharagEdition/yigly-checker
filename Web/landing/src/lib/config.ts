// Shared client configuration

// Backend API base URL (no trailing slash). Override with NEXT_PUBLIC_API_BASE_URL.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
  "https://yiglychecker-api-db06ea020fe1.herokuapp.com";

// App store listings. The Play listing is live; set NEXT_PUBLIC_APP_STORE_URL once
// the iOS app is listed (until then that button points back at the mobile section).
export const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL?.trim() || "#mobile";
// The Windows desktop app's installer (https). The site shows no Windows download until it is
// set. NEXT_PUBLIC_WINDOWS_INSTALLER_SIGNED=true hides the "unknown publisher" tip once the
// installer is code-signed.
export const WINDOWS_DOWNLOAD_URL = httpsOrEmpty(process.env.NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL);
export const WINDOWS_INSTALLER_SIGNED = process.env.NEXT_PUBLIC_WINDOWS_INSTALLER_SIGNED?.trim() === "true";

/** The URL if it is https, else "" (a typo or http:// link never becomes a download button). */
export function httpsOrEmpty(value: string | undefined): string {
  const v = value?.trim() ?? "";
  return v.startsWith("https://") ? v : "";
}

export const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() ||
  "https://play.google.com/store/apps/details?id=com.kharagedition.yiglychecker";
