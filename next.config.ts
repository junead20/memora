import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "pdf.js-extract", "mammoth", "nodemailer"],
  devIndicators: {
    position: 'bottom-right', // Move the indicator to bottom-right (less intrusive)
  },
  // On Vercel, send API requests to the Render-hosted Next.js service.
  // Leave API routes local on Render and during local development.
  async rewrites() {
    const backendUrl = process.env.API_BACKEND_URL?.replace(/\/+$/, "");
    if (!backendUrl) return [];

    return {
      beforeFiles: [
        {
          source: "/api/:path*",
          destination: `${backendUrl}/api/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
