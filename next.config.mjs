/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep `next build` from deleting files used by a running dev server.
  distDir: process.env.GP_NEXT_DIST_DIR || (process.env.NODE_ENV === 'development' ? '.next-dev' : '.next'),
  devIndicators: false,
  async redirects() {
    return [{ source: '/favicon.ico', destination: '/icon.png', permanent: true }]
  },
  experimental: {
    // Keep large icon/date packages out of route bundles when only a few
    // exports are used. This changes bundling only, not runtime behavior.
    optimizePackageImports: ['lucide-react', 'react-icons', 'date-fns'],
  },
  webpack(config) {
    // Generated CSS and framework modules contain large strings. Keep their
    // cache in memory instead of serializing those strings into pack files.
    config.cache = {
      type: 'memory',
      maxGenerations: 10,
    }
    return config
  },
  images: {
    // Profile photos and company logos are optimized when served; originals
    // remain in Storage. Shorter caching lets replaced company logos refresh.
    formats: ['image/webp'],
    qualities: [75, 80],
    minimumCacheTTL: 60,
    remotePatterns: [
      ...(process.env.NEXT_PUBLIC_SUPABASE_URL
        ? [{
            protocol: 'https',
            hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname,
            pathname: '/storage/v1/object/**',
          }]
        : []),
    ],
  },
}

export default nextConfig
