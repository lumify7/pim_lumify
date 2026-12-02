import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/publicSite';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/', '/precios', '/registro'], disallow: ['/api/', '/auth/', '/dashboard', '/admin'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
