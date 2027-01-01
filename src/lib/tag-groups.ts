import type { Language } from './i18n/locale.ts';

type Named = {
  name: string;
  original_name?: string | null;
  translations?: Record<string, string> | null;
  language?: Language | 'all' | null;
};
type GroupedTag = Named & { id: number; group?: (Named & { id: number }) | null };

export function originalName(item: Named) {
  return item.original_name ?? item.name;
}

export function explicitName(item: Named, language: Language) {
  return item.language === 'all' || item.language === language
    ? originalName(item)
    : item.translations?.[language];
}

export function localizedName(item: Named, language: Language) {
  return explicitName(item, language) ?? originalName(item);
}

export function groupTags<T extends GroupedTag>(
  tags: readonly T[],
  fallback: string,
  language?: Language,
) {
  const groups = new Map<number | null, { id: number | null; name: string; tags: T[] }>();
  for (const tag of tags) {
    const id = tag.group?.id ?? null;
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        name:
          tag.group && language
            ? localizedName(tag.group, language)
            : (tag.group?.name ?? fallback),
        tags: [],
      };
      groups.set(id, group);
    }
    group.tags.push(language ? { ...tag, name: localizedName(tag, language) } : tag);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.id === null) return -1;
    if (b.id === null) return 1;
    return a.name.localeCompare(b.name);
  });
}
