import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { isSupportedLanguage, LANGUAGE_OPTIONS, type SupportedLanguage } from './i18n.constants';
import { localizedPath } from '../seo/site-paths';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly translocoService = inject(TranslocoService);
  readonly languages = LANGUAGE_OPTIONS;

  constructor() {
    // Start hydration in the language of the prerendered document. The URL,
    // rather than browser preferences, determines the language of each page.
    const language = this.document.documentElement.lang;
    this.activateLanguage(isSupportedLanguage(language) ? language : 'en');
  }

  get activeLanguage(): SupportedLanguage {
    const language = this.translocoService.getActiveLang();
    return isSupportedLanguage(language) ? language : 'en';
  }

  activateLanguage(language: SupportedLanguage): void {
    this.translocoService.setActiveLang(language);
    this.document.documentElement.lang = language;
  }

  pathFor(language: SupportedLanguage): string {
    return localizedPath(this.router.url, language);
  }
}
