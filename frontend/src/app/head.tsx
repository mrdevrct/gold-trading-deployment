import { config } from '@/lib/config';

export default function Head() {
  const ld = {
    "@context": "https://schema.org",
    "@type": "JewelryStore",
    name: config.seo.defaultTitle || config.app.name,
    url: config.seo.siteUrl,
    logo: `${config.seo.siteUrl}${config.seo.logo}`,
    telephone: config.seo.phone,
    address: {
      "@type": "PostalAddress",
      streetAddress: config.seo.address.street,
      addressLocality: config.seo.address.city,
      postalCode: config.seo.address.postalCode,
      addressCountry: config.seo.address.country,
    },
    openingHours: "Mo-Sa 09:00-18:00",
  };

  return (
    <>
      <link rel="canonical" href={config.seo.siteUrl} />
      <link rel="alternate" hrefLang="fa-IR" href={config.seo.siteUrl} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }}
      />
    </>
  );
}
