/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { remotePatterns: [{ protocol: 'https', hostname: '**' }] },
  // Proxy API calls server-side so the browser only talks to the web origin.
  // Target is the NestJS API (prod) or sandbox demo server on :3001.
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: 'http://localhost:3001/api/v1/:path*',
      },
    ];
  },
};
module.exports = nextConfig;
