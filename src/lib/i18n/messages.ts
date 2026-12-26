import { translations } from './translations.ts';
import { type Language, isLanguage } from './locale.ts';

export type Message = keyof typeof translations;
type Value = string | number | undefined;
export type Translator = (key: Message, ...values: Value[]) => string;

// Only literals supplied by the UI are keys. Render user and API values verbatim.
export function translate(language: Language, key: Message, ...values: Value[]): string {
  const pattern = language === 'ru' ? key : translations[key][language === 'en' ? 0 : 1];
  return values.length ? pattern.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? '')) : pattern;
}

// Used by browser-only callbacks outside the component tree, e.g. file uploads.
export const browserText: Translator = (key, ...values) => {
  const language = document.documentElement.lang.split('-')[0];
  return translate(isLanguage(language) ? language : 'ru', key, ...values);
};
