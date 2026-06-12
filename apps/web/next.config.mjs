/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    // Bỏ qua việc chạy ESLint khi build vì chúng ta đã linter riêng rồi
    ignoreDuringBuilds: true,
  },
  reactStrictMode: true,
  output: "standalone"
};

export default nextConfig;