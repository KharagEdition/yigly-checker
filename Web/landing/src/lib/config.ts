// Shared client configuration

// Backend API base URL (no trailing slash). Override with NEXT_PUBLIC_API_BASE_URL.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
  "https://yiglychecker-api-db06ea020fe1.herokuapp.com";

// App store listings. The Play listing is live; set NEXT_PUBLIC_APP_STORE_URL once
// the iOS app is listed (until then that button points back at the mobile section).
export const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL?.trim() || "#mobile";
export const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() ||
  "https://play.google.com/store/apps/details?id=com.kharagedition.yiglychecker";
