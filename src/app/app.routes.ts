import { type Route, type Routes } from '@angular/router';
import { HomePageComponent } from './pages/home-page/home-page.component';
import { languageResolver } from './i18n/language.resolver';
import { SUPPORTED_LANGUAGES } from './i18n/i18n.constants';
import { localizedPath, site } from './seo/site-paths';

const components: Record<string, Pick<Route, 'component' | 'loadComponent'>> = {
  home: { component: HomePageComponent },
  compliance: { loadComponent: () => import('./pages/compliance-page/compliance-page.component').then(m => m.CompliancePageComponent) },
  contact: { loadComponent: () => import('./pages/contact-page/contact-page.component').then(m => m.ContactPageComponent) },
  customSourcing: { loadComponent: () => import('./pages/custom-sourcing-page/custom-sourcing-page.component').then(m => m.CustomSourcingPageComponent) },
  privacyPolicy: { loadComponent: () => import('./pages/privacy-policy-page/privacy-policy-page.component').then(m => m.PrivacyPolicyPageComponent) },
  faq: { loadComponent: () => import('./pages/faq-page/faq-page.component').then(m => m.FaqPageComponent) },
  sitemap: { loadComponent: () => import('./pages/sitemap-page/sitemap-page.component').then(m => m.SitemapPageComponent) },
};
const notFound: Route = {
  loadComponent: () => import('./pages/not-found-page/not-found-page.component').then(m => m.NotFoundPageComponent),
  data: { pageKey: 'notFound', titleKey: 'meta.notFound.title', descriptionKey: 'meta.notFound.description', language: 'en', noindex: true },
  resolve: { language: languageResolver },
};

export const routes: Routes = [
  ...SUPPORTED_LANGUAGES.flatMap(language => site.pages.map(page => ({
    path: localizedPath(page.path, language).slice(1),
    pathMatch: 'full' as const,
    ...components[page.key],
    data: { pageKey: page.key, titleKey: `meta.${page.key}.title`, descriptionKey: `meta.${page.key}.description`, language },
    resolve: { language: languageResolver },
  }))),
  { path: '404', ...notFound },
  { path: '**', ...notFound },
];
