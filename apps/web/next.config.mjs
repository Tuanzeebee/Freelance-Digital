/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    // Bỏ qua việc chạy ESLint khi build vì chúng ta đã linter riêng rồi
    ignoreDuringBuilds: true,
  },
  reactStrictMode: true,
  output: "standalone",
  // Same-origin API: the browser calls /api/v1/* on the web origin and Next
  // proxies to the gateway, so no CORS and the httpOnly refresh cookie
  // (SameSite=Strict, Path=/api/v1/auth) just works.
  async rewrites() {
    const gateway = process.env.API_PROXY_URL || "http://localhost:8080";
    return [{ source: "/api/v1/:path*", destination: `${gateway}/api/v1/:path*` }];
  },
  // wagmi connectors pull optional Node/React Native deps we never use
  // (https://wagmi.sh/react/guides/ssr).
  webpack: (config) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    config.resolve.fallback = { ...config.resolve.fallback, "@react-native-async-storage/async-storage": false };
    return config;
  },
};

export default nextConfig;