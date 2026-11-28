import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["gtfs-realtime-bindings"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
