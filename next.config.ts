import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its font metrics from disk; exceljs is large. Keep both out of the server bundle.
  serverExternalPackages: ["pdfkit", "exceljs"],
};

export default nextConfig;
