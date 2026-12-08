import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  async redirects() {
    return [
      // Removed: the Iris page.
      { source: "/iris", destination: "/", permanent: true },
      // Merged: tournaments and hackathons now share one Compete page.
      { source: "/tournaments", destination: "/compete", permanent: false },
      { source: "/hackathons", destination: "/compete#hackathons", permanent: false },
      // Merged: resources live inside the Workshop.
      { source: "/resources", destination: "/workshop#resources", permanent: false },
    ];
  },
};

export default nextConfig;
