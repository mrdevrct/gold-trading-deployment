import { config } from '@/lib/config';

type Props = {
  title?: string;
  description?: string;
  url?: string;
  image?: string;
};

export default function Seo({ title, description, url, image }: Props) {
  const siteUrl = config.seo.siteUrl.replace(/\/$/, '');
  const ld = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: title || config.seo.defaultTitle || config.app.name,
    description: description || config.seo.defaultDescription || config.app.description,
    url: url || siteUrl,
    telephone: config.seo.phone,
    logo: `${siteUrl}${config.seo.logo}`,
    image: image ? `${siteUrl}${image}` : `${siteUrl}${config.seo.defaultImage}`,
  };

  return (
    <>
      {url && <link rel="canonical" href={url} />}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }}
      />
    </>
  );
}
