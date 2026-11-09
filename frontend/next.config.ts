import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async redirects() {
    return [
      {
        source: "/dashboard/weekly-meetings",
        destination: "/dashboard/whats-up-madani",
        permanent: false,
      },
      {
        source: "/dashboard/weekly-meetings/:id",
        destination: "/dashboard/whats-up-madani/:id",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
