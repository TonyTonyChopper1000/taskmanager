import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  // The report route reads its fonts from disk at run time.
  outputFileTracingIncludes: { "/api/report": ["./assets/fonts/*.ttf"] },
};

export default nextConfig;
