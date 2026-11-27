import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    // Bỏ qua việc chạy ESLint khi build vì chúng ta đã linter riêng rồi
    ignoreDuringBuilds: true,
  },
  reactStrictMode: true,
  // No "X-Powered-By: Next.js" (ADR-057); Caddy strips it too.
  poweredByHeader: false,
  // A second build next to a running `next dev` (e.g. a UAT build against the
  // e2e stack) writes elsewhere instead of clobbering .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  experimental: {
    // npm workspaces hoist deps to the repo-root node_modules; trace from there
    // so .next/standalone includes them (apps/web/Dockerfile relies on this).
    outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), "../../"),
    // The /api/v1 rewrite gives up after 30s by default and answers 500; a cold
    // ai-service model load or a large file scan can take longer than that.
    proxyTimeout: 120_000,
  },
  // Same-origin API: the browser calls /api/v1/* on the web origin and Next
  // proxies to the gateway, so no CORS and the httpOnly refresh cookie
  // (SameSite=Strict, Path=/api/v1/auth) just works.
  // public/images are not content-hashed, so no `immutable`: a day fresh, then served from cache while
  // the browser revalidates in the background for a week (Next defaults public/ to max-age=0).
  async headers() {
    return [
      { source: "/images/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      // UNIHACK pitch deck (scripts/publish-pitch.sh): always revalidate so a re-published deck shows at once; not for search.
      { source: "/pitch/:path*", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "X-Robots-Tag", value: "noindex" }] },
    ];
  },
  async rewrites() {
    const gateway = process.env.API_PROXY_URL || "http://localhost:8080";
    return [
      { source: "/api/v1/:path*", destination: `${gateway}/api/v1/:path*` },
      { source: "/pitch", destination: "/pitch/index.html" },
    ];
  },
  // wagmi connectors pull optional Node/React Native deps we never use
  // (https://wagmi.sh/react/guides/ssr). Same for Privy's optional
  // @farcaster/mini-app-solana peer: Prova enables no Farcaster/Solana login.
  webpack: (config) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    config.resolve.fallback = { ...config.resolve.fallback, "@react-native-async-storage/async-storage": false, "@farcaster/mini-app-solana": false };
    return config;
  },
};

export default nextConfig;