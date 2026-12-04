import { DOCUMENT } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { ApplicationConfig, inject, isDevMode, provideAppInitializer } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideTransloco, translocoConfig, TranslocoService } from '@jsverse/transloco';

import { isSupportedLanguage, SUPPORTED_LANGUAGES } from './i18n/i18n.constants';
import { TranslocoHttpLoader } from './i18n/transloco-loader';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(),
    provideAppInitializer(() => {
      const language = inject(DOCUMENT).documentElement.lang;
      const translations = inject(TranslocoService);
      translations.setActiveLang(isSupportedLanguage(language) ? language : 'en');
      return firstValueFrom(translations.load(translations.getActiveLang()));
    }),
    provideClientHydration(),
    provideRouter(
      routes,
      withInMemoryScrolling({
        anchorScrolling: 'enabled',
        scrollPositionRestoration: 'enabled',
      }),
    ),
    provideTransloco({
      config: translocoConfig({
        availableLangs: [...SUPPORTED_LANGUAGES],
        defaultLang: 'en',
        fallbackLang: 'en',
        prodMode: !isDevMode(),
        reRenderOnLangChange: true,
      }),
      loader: TranslocoHttpLoader,
    }),
  ],
};
