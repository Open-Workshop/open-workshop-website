import { languages, type Language } from '#lib/i18n/locale.ts';
import { explicitName, originalName } from '#lib/tag-groups.ts';
import type { M } from '#lib/api/types.ts';

export type LocalizedName = Pick<
  M['GenreRead'],
  'name' | 'language' | 'translations' | 'original_name'
>;
export type SourceLanguage = Language | 'all';
export type NameAlternatives = Record<Language, readonly string[]>;

export function localizedNameDraft(
  item: LocalizedName | undefined,
  source: SourceLanguage,
  alternatives?: NameAlternatives,
) {
  const values = {
    all: source === 'all' && item ? originalName(item) : '',
    ru: '',
    en: '',
    zh: '',
  };
  for (const code of languages) {
    values[code] =
      (item && item.language !== 'all' ? explicitName(item, code) : undefined) ??
      alternatives?.[code][0] ??
      '';
  }
  if (item && !values[source]) values[source] = originalName(item);
  return { source, values };
}

export type LocalizedNameDraft = ReturnType<typeof localizedNameDraft>;

export function changeNameSource(draft: LocalizedNameDraft, next: SourceLanguage) {
  if (!draft.values[next] && (next === 'all' || draft.source === 'all'))
    draft.values[next] = draft.values[draft.source];
  draft.source = next;
}

export function localizedNameBody(
  { source, values }: LocalizedNameDraft,
  original?: LocalizedName,
  merge = false,
) {
  const translations: Record<string, string | null> = {};
  if (source !== 'all') {
    for (const code of languages) {
      if (code === source) continue;
      const value = values[code].trim() || null;
      const previous =
        original && original.language !== 'all' ? explicitName(original, code) : undefined;
      if (merge || (original && original.language !== source) || value !== (previous ?? null))
        translations[code] = value;
    }
  }
  return { name: values[source].trim(), language: source, translations };
}

export type LocalizedNameBody = ReturnType<typeof localizedNameBody>;
