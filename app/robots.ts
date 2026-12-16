import type { MetadataRoute } from 'next'

/** Let Google discover the favicon without opening private CRM routes to crawlers. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: 'Googlebot',
        allow: ['/$', '/login', '/favicon.ico', '/icon.png'],
        disallow: '/',
      },
      {
        userAgent: 'Googlebot-Image',
        allow: ['/favicon.ico', '/icon.png'],
        disallow: '/',
      },
      { userAgent: '*', disallow: '/' },
    ],
  }
}
