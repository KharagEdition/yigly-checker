import type { NextConfig } from "next";
import pkg from "./package.json";

const nextConfig: NextConfig = {
  // Sent with analytics events and feedback; "-dev" lets the dashboard leave out local runs.
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.NODE_ENV === "production" ? pkg.version : `${pkg.version}-dev`,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "**.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "**.google.com",
      },
    ],
  },
};

export default nextConfig;
