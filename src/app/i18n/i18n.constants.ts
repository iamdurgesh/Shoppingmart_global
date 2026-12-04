export const SUPPORTED_LANGUAGES = ['en', 'de', 'fr'] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export interface LanguageOption {
  readonly code: SupportedLanguage;
  readonly flag: string;
  readonly labelKey: string;
  readonly shortLabel: string;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: 'en', flag: '🇬🇧', labelKey: 'language.english', shortLabel: 'EN' },
  { code: 'de', flag: '🇩🇪', labelKey: 'language.german', shortLabel: 'DE' },
  { code: 'fr', flag: '🇫🇷', labelKey: 'language.french', shortLabel: 'FR' },
];

export function isSupportedLanguage(value: string | null | undefined): value is SupportedLanguage {
  return SUPPORTED_LANGUAGES.includes(value as SupportedLanguage);
}
