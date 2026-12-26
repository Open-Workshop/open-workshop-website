export const languages = ['ru', 'en', 'zh'] as const;
export type Language = (typeof languages)[number];
export type LanguagePicker = 'notice' | 'footer';
export const languageName = { ru: 'Русский', en: 'English', zh: '简体中文' };
export const languageTag = { ru: 'ru', en: 'en', zh: 'zh-Hans' };
export const languageCookie = 'ow_language';

export function isLanguage(value: string | undefined): value is Language {
  return languages.some((language) => language === value);
}

export function selectLanguage(saved: string | undefined, header: string | null) {
  if (isLanguage(saved)) return { language: saved, confirmed: true };
  let language: Language = 'ru';
  let best = 0;
  // Accept regional variants and keep browser order when priorities match.
  for (const entry of header?.split(',') ?? []) {
    const match = /^([a-z]+)(?:-[a-z0-9]+)*(?:\s*;\s*q\s*=\s*(0(?:\.\d+)?|1(?:\.0+)?))?$/i.exec(
      entry.trim(),
    );
    const code = match?.[1].toLowerCase();
    const priority = Number(match?.[2] ?? 1);
    if (isLanguage(code) && priority > best) {
      language = code;
      best = priority;
    }
  }
  return { language, confirmed: false };
}
