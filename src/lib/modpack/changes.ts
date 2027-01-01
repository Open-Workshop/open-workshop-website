import type { M } from '#lib/api/types.ts';
import type { Entry } from './graph.ts';

// Keep a longest increasing subsequence of existing positions. All other
// positions are absolute in the final list, independent of mutation order.
function unchangedOrder(previous: Map<number, number>, entries: readonly { id: number }[]) {
  const tails: number[] = [];
  const parent = new Map<number, number>();
  for (const { id } of entries) {
    const pos = previous.get(id);
    if (pos == null) continue;
    let lo = 0,
      hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (previous.get(tails[mid])! < pos) lo = mid + 1;
      else hi = mid;
    }
    if (lo) parent.set(id, tails[lo - 1]);
    tails[lo] = id;
  }
  const keep = new Set<number>();
  for (let id = tails.at(-1); id !== undefined; id = parent.get(id)) keep.add(id);
  return keep;
}

export function memberChanges(
  revision: number,
  before: readonly Pick<M['ModpackModRead'], 'mod_id' | 'build_id' | 'auto_added'>[],
  after: readonly Pick<Entry, 'id' | 'build_id' | 'auto_added'>[],
): M['ModpackModsPatch'] | undefined {
  const old = new Map(before.map((m, n) => [m.mod_id, n]));
  const keep = unchangedOrder(old, after);
  const add: M['MemberAdd'][] = [];
  const update: M['MemberUpdate'][] = [];
  for (const [sort_order, { id: mod_id, build_id, auto_added }] of after.entries()) {
    const index = old.get(mod_id);
    if (index === undefined) {
      add.push({ mod_id, build_id: build_id!, auto_added, sort_order });
      continue;
    }
    old.delete(mod_id);
    const change: M['MemberUpdate'] = { mod_id };
    if (!keep.has(mod_id)) change.sort_order = sort_order;
    if (build_id !== before[index].build_id) change.build_id = build_id;
    if (auto_added !== before[index].auto_added) change.auto_added = auto_added;
    if (Object.keys(change).length > 1) update.push(change);
  }
  const remove = [...old.keys()];
  if (add.length || update.length || remove.length) return { revision, add, update, remove };
}
