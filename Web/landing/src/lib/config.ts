// Shared client configuration

// Backend API base URL (no trailing slash). Override with NEXT_PUBLIC_API_BASE_URL.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
  "https://yiglychecker-api-p7ljj.ondigitalocean.app";

// App store listings. Set NEXT_PUBLIC_APP_STORE_URL / NEXT_PUBLIC_PLAY_STORE_URL;
// until then the buttons point back at the mobile section.
export const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL?.trim() || "#mobile";
export const PLAY_STORE_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() || "#mobile";
