import { PrerenderFallback, RenderMode, type ServerRoute } from '@angular/ssr';
import { SUPPORTED_LANGUAGES } from './i18n/i18n.constants';
import { localizedPath, site } from './seo/site-paths';

export const serverRoutes: ServerRoute[] = [{
  path: '**',
  renderMode: RenderMode.Prerender,
  fallback: PrerenderFallback.None,
  async getPrerenderParams() {
    return [
      ...SUPPORTED_LANGUAGES.flatMap(language => site.pages.map(page => ({ '**': localizedPath(page.path, language).slice(1) }))),
      { '**': '404' },
    ];
  },
}];
