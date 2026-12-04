import site from './site.config.json';
import { type SupportedLanguage } from '../i18n/i18n.constants';

export { site };

export function basePath(url: string): string {
  return url.split(/[?#]/, 1)[0].replace(/^\/(de|fr)(?=\/|$)/, '').replace(/^\/+|\/+$/g, '');
}

export function localizedPath(path: string, language: SupportedLanguage): string {
  const bare = basePath(path);
  const prefix = language === 'en' ? '' : language;
  return '/' + [prefix, bare].filter(Boolean).join('/');
}
