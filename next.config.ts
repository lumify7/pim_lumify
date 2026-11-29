import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Permite compilar en otra carpeta sin interferir con `npm run dev`
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '*.supabase.co' }],
  },
};

export default nextConfig;
