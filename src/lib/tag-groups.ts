type GroupedTag = { id: number; group?: { id: number; name: string } | null };

export function groupTags<T extends GroupedTag>(tags: readonly T[], fallback: string) {
  const groups = new Map<number | null, { id: number | null; name: string; tags: T[] }>();
  for (const tag of tags) {
    const id = tag.group?.id ?? null;
    let group = groups.get(id);
    if (!group) {
      group = { id, name: tag.group?.name ?? fallback, tags: [] };
      groups.set(id, group);
    }
    group.tags.push(tag);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.id === null) return -1;
    if (b.id === null) return 1;
    return a.name.localeCompare(b.name);
  });
}
