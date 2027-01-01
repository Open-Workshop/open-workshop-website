import type { CatalogCard, M } from '#lib/api/types.ts';

export type Edge = { source_mod_id: number; target_mod_id: number };
export type Entry = Pick<CatalogCard, 'id' | 'name' | 'logo' | 'sizeDirect' | 'adult'> & {
  auto_added: boolean;
  build_id?: number;
  filename?: string | null;
  version_name?: string | null;
  buildTags?: M['TagRead'][];
};
export type Composition = {
  items: Entry[];
  edges: Edge[];
  conflicts: Edge[];
  missing: Entry[];
  issues?: string[];
  warnings?: string[];
  installSeparately?: Record<string, string>;
};

export function bytes(rows: Entry[]) {
  return rows.reduce((sum, m) => sum + (m.sizeDirect ?? 0), 0);
}

export function connections(edges: Edge[], reverse = false) {
  const graph = new Map<number, number[]>();
  for (const edge of edges) {
    const from = reverse ? edge.target_mod_id : edge.source_mod_id;
    const to = reverse ? edge.source_mod_id : edge.target_mod_id;
    if (!graph.has(from)) graph.set(from, []);
    graph.get(from)!.push(to);
  }
  return graph;
}

// A node can have several parents, and imported mods can contain cycles.
export function reachable(graph: Map<number, number[]>, roots: Iterable<number>) {
  const seen = new Set(roots);
  for (const id of seen) for (const child of graph.get(id) ?? []) seen.add(child);
  return seen;
}

export function branch(items: Entry[], edges: Edge[], id: number) {
  const forward = connections(edges),
    reverse = connections(edges, true);
  const own = reachable(forward, [id]);
  // On large packs a single shared library can pull most of the pack into a
  // branch. Keep the dependencies and all consumers of the selected mod.
  // Keep the wider context for small branches of up to 16 cards.
  const context = reachable(forward, reachable(reverse, own));
  const related = context.size <= 16 ? context : new Set([...own, ...reachable(reverse, [id])]);
  const shared = new Set([...own].filter((key) => (reverse.get(key)?.length ?? 0) > 1));
  return { own, shared, items: items.filter((m) => related.has(m.id)) };
}

// Only prune automatic dependencies belonging exclusively to the removed branch.
export function without(items: Entry[], edges: Edge[], id: number) {
  const forward = connections(edges);
  const branch = reachable(forward, [id]);
  const kept = items.filter((m) => m.id !== id && (!m.auto_added || !branch.has(m.id)));
  const needed = reachable(
    forward,
    kept.map((m) => m.id),
  );
  return items.filter((m) => m.id !== id && (!branch.has(m.id) || needed.has(m.id)));
}

export function reordered(items: Entry[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return items;
  const next = items.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function chunks<T>(values: T[], size: number) {
  const groups: T[][] = [];
  for (let i = 0; i < values.length; i += size) groups.push(values.slice(i, i + size));
  return groups;
}

export function sameComposition(left: Entry[], right: Entry[]) {
  return (
    left.length === right.length &&
    left.every(
      (item, i) =>
        item.id === right[i].id &&
        item.build_id === right[i].build_id &&
        item.auto_added === right[i].auto_added,
    )
  );
}
