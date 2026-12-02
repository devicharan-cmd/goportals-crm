/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  experimental: {
    // Keep large icon/date packages out of route bundles when only a few
    // exports are used. This changes bundling only, not runtime behavior.
    optimizePackageImports: ['lucide-react', 'react-icons', 'date-fns'],
  },
  webpack(config, { dev }) {
    if (dev) {
      // Avoid serializing large generated module strings into Webpack's
      // filesystem cache. Memory caching keeps fast incremental rebuilds
      // without the PackFileCacheStrategy warnings.
      config.cache = {
        type: 'memory',
        maxGenerations: 10,
      }
    }
    return config
  },
  images: {
    // Keep the existing image format/cache settings for local and optimized
    // images; remote avatars bypass the optimizer to avoid server fetch timeouts.
    formats: ['image/avif', 'image/webp'],
    // Avatar images currently request quality=90; keep that existing quality
    // explicit so it remains supported by Next 16+.
    qualities: [90],
    minimumCacheTTL: 31536000,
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
