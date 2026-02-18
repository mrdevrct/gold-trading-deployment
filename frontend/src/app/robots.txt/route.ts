import { config } from '@/lib/config';
import { NextResponse } from 'next/server';

export async function GET() {
  const siteUrl = config.seo.siteUrl.replace(/\/$/, '');
  const body = `User-agent: *
Disallow: /dashboard
Disallow: /admin
Disallow: /api/
Disallow: /_next/
Allow: /
Crawl-delay: 10

Sitemap: ${siteUrl}/sitemap.xml
Host: ${siteUrl}
`;

  return new NextResponse(body, {
    headers: { 'Content-Type': 'text/plain' },
  });
}
