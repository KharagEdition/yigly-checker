// Shared client configuration

/**
 * The editor's English AI check runs on Chrome's built-in model (Gemini Nano) when it is on the device,
 * and the server answers otherwise (lib/device-ai). Off unless NEXT_PUBLIC_DEVICE_AI=true at build time:
 * the model scored lower than the server's in the benchmark, so it starts as a measured trial.
 */
export const DEVICE_AI_ENABLED = process.env.NEXT_PUBLIC_DEVICE_AI?.trim() === "true";

// Backend API base URL (no trailing slash). Override with NEXT_PUBLIC_API_BASE_URL.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
  "https://yiglychecker-api-db06ea020fe1.herokuapp.com";

// App store listings. The Play listing is live; set NEXT_PUBLIC_APP_STORE_URL once
// the iOS app is listed (until then that button points back at the mobile section).
export const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL?.trim() || "#mobile";
// The Windows desktop app's installer: an https URL, or a file this site serves under /downloads/
// (scripts/deploy-local/deploy-web.ps1 copies the installer there and sets these at deploy time).
// The site shows "coming soon" instead of a Windows download until it is set.
// NEXT_PUBLIC_WINDOWS_INSTALLER_SIGNED=true hides the "unknown publisher" tip once it is code-signed.
export const WINDOWS_DOWNLOAD_URL = downloadUrlOrEmpty(process.env.NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL);
export const WINDOWS_INSTALLER_SIGNED = process.env.NEXT_PUBLIC_WINDOWS_INSTALLER_SIGNED?.trim() === "true";
export const WINDOWS_INSTALLER = installerInfo(
  process.env.NEXT_PUBLIC_WINDOWS_INSTALLER_VERSION,
  process.env.NEXT_PUBLIC_WINDOWS_INSTALLER_SIZE,
  process.env.NEXT_PUBLIC_WINDOWS_INSTALLER_SHA256,
);

/** The URL if it is https, else "" (a typo or http:// link never becomes a download button). */
export function httpsOrEmpty(value: string | undefined): string {
  const v = value?.trim() ?? "";
  return v.startsWith("https://") ? v : "";
}

/** An https URL, or a path to a file of this site's /downloads/ folder; else "". */
export function downloadUrlOrEmpty(value: string | undefined): string {
  const v = value?.trim() ?? "";
  if (/^\/downloads\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(v) && !v.includes("..")) return v;
  return httpsOrEmpty(v);
}

export interface InstallerInfo {
  version: string;
  /** Bytes. */
  size: number;
  /** Lower-case hex. */
  sha256: string;
}

/** Version, size and SHA-256 shown under the download button; null unless all three are valid. */
export function installerInfo(version?: string, size?: string, sha256?: string): InstallerInfo | null {
  const v = version?.trim() ?? "";
  const bytes = Number(size?.trim());
  const hash = sha256?.trim().toLowerCase() ?? "";
  if (!/^\d+\.\d+\.\d+([.-][0-9A-Za-z.-]+)?$/.test(v)) return null;
  if (!Number.isSafeInteger(bytes) || bytes <= 0) return null;
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  return { version: v, size: bytes, sha256: hash };
}

// The browser extension's Chrome Web Store listing (https only). Until it is set, /download says
// "coming soon" for the extension, as it does for iPhone until NEXT_PUBLIC_APP_STORE_URL is set.
export const CHROME_EXTENSION_URL = httpsOrEmpty(process.env.NEXT_PUBLIC_CHROME_EXTENSION_URL);

export const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() ||
  "https://play.google.com/store/apps/details?id=com.kharagedition.yiglychecker";
