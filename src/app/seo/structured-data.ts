import { type SupportedLanguage } from '../i18n/i18n.constants';
import { localizedPath, site } from './site-paths';

type Page = (typeof site.pages)[number];
type Translate = (key: string) => string;

export function buildStructuredData(page: Page, language: SupportedLanguage, translate: Translate): object {
  const url = site.origin + localizedPath(page.path, language);
  const organizationId = `${site.origin}/#organization`;
  const websiteId = `${site.origin}/#website`;
  const title = translate(`meta.${page.key}.title`);
  const description = translate(`meta.${page.key}.description`);
  const webPage: Record<string, unknown> = {
    '@type': page.schemaType,
    '@id': `${url}#webpage`,
    url,
    name: title,
    description,
    inLanguage: language,
    isPartOf: { '@id': websiteId },
    about: { '@id': organizationId },
  };
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization', '@id': organizationId,
      name: site.name, url: `${site.origin}/`,
      logo: { '@type': 'ImageObject', url: `${site.origin}/shoppingmart-logo.png`, width: 1800, height: 416 },
      email: site.email,
      sameAs: ['https://www.linkedin.com/company/shopping-mart-exports/'],
      contactPoint: { '@type': 'ContactPoint', contactType: 'sales', email: site.email, availableLanguage: site.languages },
    },
    { '@type': 'WebSite', '@id': websiteId, url: `${site.origin}/`, name: site.name, publisher: { '@id': organizationId }, inLanguage: site.languages },
    webPage,
  ];
  if (page.path) {
    webPage['breadcrumb'] = { '@id': `${url}#breadcrumb` };
    graph.push({
      '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: translate('discovery.home'), item: site.origin + localizedPath('', language) },
        { '@type': 'ListItem', position: 2, name: translate(page.labelKey), item: url },
      ],
    });
  }
  if (page.key === 'faq') {
    webPage['mainEntity'] = site.faqIds.map(id => ({
      '@type': 'Question', name: translate(`faq.items.${id}.question`),
      acceptedAnswer: { '@type': 'Answer', text: translate(`faq.items.${id}.answer`) },
    }));
  }
  if (page.key === 'customSourcing') {
    webPage['mainEntity'] = { '@id': `${url}#service` };
    graph.push({ '@type': 'Service', '@id': `${url}#service`, name: translate(page.labelKey), description, url, provider: { '@id': organizationId } });
  }
  if (page.key === 'sitemap') {
    webPage['mainEntity'] = {
      '@type': 'ItemList', itemListElement: site.pages.map((item, index) => ({
        '@type': 'ListItem', position: index + 1, name: translate(item.labelKey), url: site.origin + localizedPath(item.path, language),
      })),
    };
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
