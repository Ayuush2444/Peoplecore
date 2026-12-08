import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  async rewrites() {
    return [{
      source: '/api/v1/:path*',
      destination: (process.env.PEOPLECORE_API_URL ?? 'http://127.0.0.1:4317') + '/api/v1/:path*',
    }];
  },
};

export default config;

