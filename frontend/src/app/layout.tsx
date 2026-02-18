import type { Metadata } from 'next';
import { Toaster } from 'react-hot-toast';
import localFont from 'next/font/local';

import { config } from '@/lib/config';

import AuthProvider from '@/providers/AuthProvider';

import './globals.css';

const yekan = localFont({
  src: [
    { path: '../../public/fonts/IRANYekanWebFn.woff2', weight: '400', style: 'normal' },
    { path: '../../public/fonts/IRANYekanWebFn-Medium.woff2', weight: '500', style: 'normal' },
    { path: '../../public/fonts/IRANYekanWebFn-Bold.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-yekan',
});

export const metadata: Metadata = {
  title: {
    default: config.app.name,
    template: `%s | ${config.app.name}`,
  },
  description: config.app.description,
  keywords: ['طلا', 'خرید طلا', 'فروش طلا', 'سکه', 'قیمت طلا'],
  authors: [{ name: 'فروشگاه طلا فقیهی' }],
  viewport: 'width=device-width, initial-scale=1',
  metadataBase: new URL(config.seo.siteUrl),
  alternates: {
    canonical: config.seo.siteUrl,
    languages: {
      'fa-IR': config.seo.siteUrl,
    },
  },
  openGraph: {
    title: config.app.name,
    description: config.app.description,
    url: config.seo.siteUrl,
    siteName: config.app.name,
    images: [
      {
        url: `${config.seo.siteUrl}${config.seo.defaultImage}`,
        width: 1200,
        height: 630,
        alt: config.app.name,
      },
    ],
    locale: config.seo.locale,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: config.app.name,
    description: config.app.description,
    site: config.seo.siteUrl,
    images: [`${config.seo.siteUrl}${config.seo.defaultImage}`],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body
        className={`${yekan.variable} min-h-screen bg-primary text-secondary antialiased`}
        style={{ fontFamily: 'var(--font-yekan), sans-serif' }}
      >
        <AuthProvider>
          {children}
          <Toaster
            position="top-center"
            toastOptions={{
              duration: config.ui.toastDuration,
              style: {
                fontFamily: 'var(--font-vazirmatn)',
                direction: 'rtl',
              },
              success: {
                iconTheme: {
                  primary: '#22c55e',
                  secondary: '#fff',
                },
              },
              error: {
                iconTheme: {
                  primary: '#ef4444',
                  secondary: '#fff',
                },
              },
            }}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
