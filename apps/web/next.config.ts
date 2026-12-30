import type { NextConfig } from 'next';

// The browser only talks to this site. /api/* is passed on to the NestJS server, so cookies are
// first-party and there is no CORS to set up. Next.js reads API_URL when it builds, not when it starts.
const apiUrl = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');

const config: NextConfig = {
  poweredByHeader: false,
  // Lets a phone on the same Wi-Fi load the dev server, e.g. DEV_ORIGINS=192.168.0.164
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? '').split(',').filter(Boolean),
  rewrites: async () => [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        // The order page's address is its password, so it must not leak to other sites.
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=()' },
      ],
    },
  ],
};

export default config;
