import type { NextConfig } from "next";

type NextConfigWithESLint = NextConfig & {
  eslint?: {
    ignoreDuringBuilds?: boolean;
  };
};

const nextConfig: NextConfigWithESLint = {
  /* config options here */
  reactCompiler: true,

  reactStrictMode: true,

  // تنظیمات تصاویر
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },

  // ریدایرکت‌ها
  async redirects() {
    return [
      {
        source: "/home",
        destination: "/dashboard",
        permanent: true,
      },
    ];
  },

  // هدرهای امنیتی
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
        ],
      },
    ];
  },

  env: {
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME || "Gold Trading",
    // برای محیط‌هایی که env ست نشده (مثل بعضی deployها)
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "https://faghihigold.ir",
    // در صورت نیاز برای تنظیم آدرس بک‌اند/پراکسی در production
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "",
    NEXT_PUBLIC_API_PROXY_URL: process.env.NEXT_PUBLIC_API_PROXY_URL || "",
  },

  // غیرفعال کردن x-powered-by header
  poweredByHeader: false,

  // فشرده‌سازی
  compress: true,

  // تنظیمات TypeScript
  typescript: {
    // در production اگر خطای تایپ داشته باشیم، build متوقف می‌شود
    ignoreBuildErrors: false,
  },

  // تنظیمات ESLint
  eslint: {
    // در production اگر خطای lint داشته باشیم، build متوقف می‌شود
    ignoreDuringBuilds: false,
  },
};

export default nextConfig;
