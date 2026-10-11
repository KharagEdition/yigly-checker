// Shared client configuration

// Backend API base URL (no trailing slash). Override with NEXT_PUBLIC_API_BASE_URL.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
  "https://yiglychecker-api-p7ljj.ondigitalocean.app";
