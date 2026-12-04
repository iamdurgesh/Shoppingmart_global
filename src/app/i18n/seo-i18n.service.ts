import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { filter, merge, startWith, switchMap, take } from 'rxjs';

import { SUPPORTED_LANGUAGES, isSupportedLanguage } from './i18n.constants';
import { localizedPath, site } from '../seo/site-paths';
import { buildStructuredData } from '../seo/structured-data';

@Injectable({ providedIn: 'root' })
export class SeoI18nService {
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly translocoService = inject(TranslocoService);
  private hasStarted = false;

  start(): void {
    if (this.hasStarted) {
      return;
    }

    this.hasStarted = true;

    merge(
      this.router.events.pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd)),
      this.translocoService.langChanges$,
    )
      .pipe(
        startWith(null),
        switchMap(() => this.translocoService.load(this.translocoService.getActiveLang()).pipe(take(1))),
      )
      .subscribe(() => this.updateMeta());
  }

  private updateMeta(): void {
    const snapshot = this.getDeepestSnapshot(this.activatedRoute.snapshot);
    const titleKey = this.readRouteData(snapshot, 'titleKey');
    const descriptionKey = this.readRouteData(snapshot, 'descriptionKey');

    const pageTitle = titleKey ? this.translocoService.translate(titleKey) : '';
    const pageDescription = descriptionKey ? this.translocoService.translate(descriptionKey) : '';
    const canonicalUrl = this.getCanonicalUrl();

    if (pageTitle) {
      this.title.setTitle(pageTitle);
      this.updatePropertyMeta('og:title', pageTitle);
      this.updateNamedMeta('twitter:title', pageTitle);
    }

    if (pageDescription) {
      this.updateNamedMeta('description', pageDescription);
      this.updatePropertyMeta('og:description', pageDescription);
      this.updateNamedMeta('twitter:description', pageDescription);
    }

    this.updatePropertyMeta('og:url', canonicalUrl);
    this.updatePropertyMeta('og:locale', this.getOpenGraphLocale());
    const page = site.pages.find(page => page.key === snapshot.data['pageKey']);
    const language = this.translocoService.getActiveLang();
    const noindex = snapshot.data['noindex'] === true || !page;
    const robots = noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
    this.updateNamedMeta('robots', robots);
    this.updateNamedMeta('googlebot', robots);
    this.document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach(link => link.parentNode?.removeChild(link));
    const previousSchema = this.document.getElementById('site-structured-data');
    previousSchema?.parentNode?.removeChild(previousSchema);
    if (noindex || !page || !isSupportedLanguage(language)) {
      const canonical = this.document.head.querySelector('link[rel="canonical"]');
      canonical?.parentNode?.removeChild(canonical);
      return;
    }
    this.updateCanonicalLink(canonicalUrl);
    for (const alternate of [...SUPPORTED_LANGUAGES, 'x-default'] as const) {
      const link = this.document.createElement('link');
      link.rel = 'alternate';
      link.hreflang = alternate;
      link.href = site.origin + localizedPath(page.path, alternate === 'x-default' ? 'en' : alternate);
      this.document.head.appendChild(link);
    }
    const structuredData = this.document.createElement('script');
    structuredData.id = 'site-structured-data';
    structuredData.type = 'application/ld+json';
    structuredData.textContent = JSON.stringify(buildStructuredData(page, language, key => this.translocoService.translate(key))).replace(/</g, '\\u003c');
    this.document.head.appendChild(structuredData);
  }

  private getCanonicalUrl(): string {
    const routePath = this.router.url.split(/[?#]/, 1)[0];
    const normalizedPath = routePath === '/' ? '/' : routePath.replace(/\/$/, '');

    return `${site.origin}${normalizedPath}`;
  }

  private getOpenGraphLocale(): string {
    const localeByLanguage: Readonly<Record<string, string>> = {
      de: 'de_DE',
      en: 'en_GB',
      fr: 'fr_FR',
    };

    return localeByLanguage[this.translocoService.getActiveLang()] ?? localeByLanguage['en'];
  }

  private updateNamedMeta(name: string, content: string): void {
    this.meta.updateTag({ name, content });
  }

  private updatePropertyMeta(property: string, content: string): void {
    this.meta.updateTag({ property, content }, `property='${property}'`);
  }

  private updateCanonicalLink(url: string): void {
    let canonicalLink = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');

    if (!canonicalLink) {
      canonicalLink = this.document.createElement('link');
      canonicalLink.rel = 'canonical';
      this.document.head.appendChild(canonicalLink);
    }

    canonicalLink.href = url;
  }

  private getDeepestSnapshot(snapshot: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
    let currentSnapshot = snapshot;

    while (currentSnapshot.firstChild) {
      currentSnapshot = currentSnapshot.firstChild;
    }

    return currentSnapshot;
  }

  private readRouteData(snapshot: ActivatedRouteSnapshot, key: string): string | null {
    const value = snapshot.data[key];
    return typeof value === 'string' ? value : null;
  }
}
