import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its font metrics from disk; exceljs is large. Keep both out of the server bundle.
  serverExternalPackages: ["pdfkit", "exceljs", "pdf-parse"],
  // In dev, every punch writes the SQLite files in prisma/; without this each write triggers a rebuild,
  // and a machine request arriving mid-rebuild fails.
  webpack(config, { dev }) {
    if (dev) config.watchOptions = { ...config.watchOptions, ignored: /[\\/](node_modules|\.git|\.next)[\\/]|[\\/]prisma[\\/][^\\/]+\.db(-journal)?$/ };
    return config;
  },
  // Some eSSL firmware asks for the .aspx names used by eTimeTrackLite; serve the same handlers.
  async rewrites() {
    return ["cdata", "getrequest", "devicecmd"].map((p) => ({ source: `/iclock/${p}.aspx`, destination: `/iclock/${p}` }));
  },
};

export default nextConfig;
