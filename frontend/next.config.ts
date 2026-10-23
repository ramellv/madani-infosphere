import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
