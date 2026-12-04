import { inject } from '@angular/core';
import { type ResolveFn } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from './language.service';
import { isSupportedLanguage, type SupportedLanguage } from './i18n.constants';

export const languageResolver: ResolveFn<SupportedLanguage> = async (route) => {
  const languageService = inject(LanguageService);
  const translations = inject(TranslocoService);
  const candidate: unknown = route.data['language'];
  const language = typeof candidate === 'string' && isSupportedLanguage(candidate) ? candidate : 'en';
  languageService.activateLanguage(language);
  await firstValueFrom(translations.load(language));
  return language;
};
