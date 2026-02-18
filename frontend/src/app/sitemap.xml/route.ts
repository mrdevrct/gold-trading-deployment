/* eslint-disable @typescript-eslint/no-explicit-any */
import { config } from '@/lib/config';
import { NextResponse } from 'next/server';

function flattenRoutes(obj: any): string[] {
  const res = new Set<string>();
  const walk = (val: any) => {
    if (typeof val === 'string') {
      res.add(val);
      return;
    }
    if (typeof val === 'object' && val !== null) {
      Object.values(val).forEach(walk);
    }
  };
  walk(obj);
  return Array.from(res);
}

export async function GET() {
  const baseUrl = config.seo.siteUrl.replace(/\/$/, '');
  const routes = flattenRoutes(config.routes);
  // Exclude dashboard/admin/internal and api routes from public sitemap
  const publicRoutes = routes.filter(
    (r) => !r.startsWith('/dashboard') && !r.includes('/admin') && !r.startsWith('/api')
  );

  if (!publicRoutes.includes('/')) publicRoutes.unshift('/');

  const now = new Date().toISOString();

  const pages = publicRoutes.map((loc) => {
    const priority = loc === '/' ? 1.0 : loc === '/prices' ? 0.8 : 0.5;
    const changefreq = loc === '/' || loc === '/prices' ? 'daily' : 'monthly';
    return { loc, changefreq, priority, lastmod: now };
  });

  const urls = pages
    .map(
      (p) => `
    <url>
      <loc>${baseUrl}${p.loc}</loc>
      <lastmod>${p.lastmod}</lastmod>
      <changefreq>${p.changefreq}</changefreq>
      <priority>${p.priority}</priority>
    </url>`
    )
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${urls}
  </urlset>`;

  return new NextResponse(xml, {
    headers: { 'Content-Type': 'application/xml' },
  });
}
