import type { CatalogCard } from '#lib/api/types.ts';
import { managerClient, checked } from '#lib/api/browser.ts';
import { fallbackImage } from '#lib/config.ts';
import { canShowAdult } from '#lib/age.ts';
import {
  chunks,
  conflictBatches,
  connections,
  reachable,
  reordered,
  without,
  type Entry,
  type Edge,
  type Composition,
} from './graph.ts';

function sameComposition(left: Entry[], right: Entry[]) {
  return (
    left.length === right.length &&
    left.every(
      (item, index) => item.id === right[index].id && item.auto_added === right[index].auto_added,
    )
  );
}

function empty(items: Entry[] = []): Composition {
  return { items, edges: [], missing: [], conflicts: [] };
}
function present(card: CatalogCard, auto_added = false): Entry {
  const { id, name, logo, sizeDirect, adult } = card;
  return { id, name, logo, sizeDirect, adult, auto_added };
}

async function analyze(
  client: ReturnType<typeof managerClient>,
  game_id: number,
  items: Entry[],
  roots: number[],
  signal: AbortSignal,
) {
  const ids = new Set(items.map((item) => item.id));
  const links = new Map<string, Edge>();
  const absent = new Map<number, Entry>();
  for (const mods_ids of chunks([...ids], 90)) {
    const graph = checked(
      await client.GET('/mods/build/dependencies/missing', {
        params: { query: { mods_ids, game_id } },
        signal,
      }),
    )!;
    for (const edge of graph.edges) links.set(edge.source_mod_id + ':' + edge.target_mod_id, edge);
    for (const { mod_id: id, mod_name: name } of graph.nodes) {
      if (!ids.has(id))
        absent.set(id, {
          id,
          name,
          logo: fallbackImage,
          auto_added: true,
          sizeDirect: null,
          adult: false,
        });
    }
  }
  const edges = [...links.values()];
  const needed = reachable(connections(edges), roots);
  const added = [...absent.values()].filter((item) => needed.has(item.id));
  for (const batch of chunks(
    added.map((m) => m.id),
    50,
  )) {
    const result = checked(
      await client.GET('/mods', {
        params: { query: { ids: batch, page_size: 50, adult: -1, include: ['resources'] } },
        signal,
      }),
    )!;
    for (const mod of result.items) {
      const entry = absent.get(mod.id);
      if (!entry) continue;
      entry.sizeDirect = mod.size_direct ?? null;
      entry.adult = mod.adult;
      if (!entry.adult || canShowAdult(false, mod.public))
        entry.logo = mod.resources?.find((r) => r.type === 'logo')?.url ?? fallbackImage;
    }
  }
  const next = items.concat(added);
  const conflicts = new Map<string, Edge>();
  for (const mods_ids of conflictBatches(next.map((m) => m.id))) {
    const result = checked(
      await client.GET('/mods/build/conflicts', { params: { query: { mods_ids } }, signal }),
    )!;
    for (const e of result.edges)
      conflicts.set([e.source_mod_id, e.target_mod_id].sort().join(':'), e);
  }
  return {
    items: next,
    edges,
    conflicts: [...conflicts.values()],
    missing: [...absent.values()].filter((m) => !needed.has(m.id)),
  };
}

export class PackDraft {
  current = $state.raw<Composition>(empty());
  original = $state.raw<Entry[]>([]);
  past = $state.raw<Composition[]>([]);
  future = $state.raw<Composition[]>([]);
  pending = $state(false);
  failed = $state(false);
  review = $state.raw<Composition | null>(null);
  removal = $state<number | null>(null);
  selected = $state<number | null>(null);
  items = $derived(this.current.items);
  byId = $derived(new Map(this.items.map((m) => [m.id, m])));
  changed = $derived(!sameComposition(this.items, this.original));
  originalIds = $derived(new Set(this.original.map((m) => m.id)));
  parents = $derived(connections(this.current.edges, true));
  dependencies = $derived(connections(this.current.edges));
  remaining = $derived(
    this.removal === null ? this.items : without(this.items, this.current.edges, this.removal),
  );
  conflict = $derived.by(() => {
    const state = this.review ?? this.current;
    const edge =
      state.conflicts.find(
        (e) => !this.byId.has(e.source_mod_id) || !this.byId.has(e.target_mod_id),
      ) ?? state.conflicts[0];
    return edge
      ? [edge.source_mod_id, edge.target_mod_id]
          .map((id) => state.items.find((m) => m.id === id)!)
          .sort((a, b) => Number(this.byId.has(b.id)) - Number(this.byId.has(a.id)))
      : [];
  });
  private request?: AbortController;
  private game = 0;
  private timeout = 10000;
  private client: () => ReturnType<typeof managerClient>;
  constructor(client: () => ReturnType<typeof managerClient>) {
    this.client = client;
  }
  stop() {
    this.request?.abort();
    this.pending = false;
  }
  reset(
    game: number,
    entries: { mod_id: number; auto_added: boolean }[],
    cards: CatalogCard[],
    timeout = 10000,
  ) {
    this.timeout = timeout;
    this.stop();
    this.game = game;
    const available = new Map(cards.map((m) => [m.id, m]));
    const items = entries.map(({ mod_id: id, auto_added }) => {
      const card = available.get(id);
      return card
        ? present(card, auto_added)
        : { id, name: '#' + id, logo: fallbackImage, sizeDirect: null, adult: false, auto_added };
    });
    this.original = items;
    this.current = empty(items);
    this.past = [];
    this.future = [];
    this.failed = false;
    this.review = null;
    this.removal = null;
    this.selected = null;
    if (items.length) void this.retry();
  }
  async retry() {
    const state = await this.inspect(this.items, []);
    if (state) this.current = state;
  }
  private async inspect(items: Entry[], roots: number[]) {
    this.stop();
    const controller = (this.request = new AbortController());
    this.pending = true;
    this.failed = false;
    try {
      const data = await analyze(
        this.client(),
        this.game,
        items,
        roots,
        AbortSignal.any([controller.signal, AbortSignal.timeout(this.timeout)]),
      );
      if (!controller.signal.aborted) return data;
    } catch (error) {
      if (!controller.signal.aborted) {
        this.failed = true;
        console.error(error);
      }
    } finally {
      if (!controller.signal.aborted) this.pending = false;
    }
  }
  commit(next: Composition) {
    if (sameComposition(next.items, this.items)) {
      this.review = null;
      this.removal = null;
      this.current = next;
      return;
    }
    this.past = [...this.past.slice(-49), this.current];
    this.current = next;
    this.future = [];
    this.review = null;
    this.removal = null;
  }
  undo() {
    if (this.pending || !this.past.length) return;
    this.future = [...this.future, this.current];
    this.current = this.past.at(-1)!;
    this.past = this.past.slice(0, -1);
    this.review = null;
    this.removal = null;
  }
  redo() {
    if (this.pending || !this.future.length) return;
    this.past = [...this.past, this.current];
    this.current = this.future.at(-1)!;
    this.future = this.future.slice(0, -1);
    this.review = null;
    this.removal = null;
  }
  move(id: number, to: number) {
    if (this.pending || this.removal !== null) return;
    const items = reordered(
      this.items,
      this.items.findIndex((m) => m.id === id),
      to,
    );
    if (items !== this.items) this.commit({ ...this.current, items });
  }
  async add(cards: CatalogCard[], review = false) {
    if (this.pending) return;
    const mods = cards
      .filter((m) => !this.byId.has(m.id) && m.gameId === this.game)
      .map((m) => present(m));
    if (!mods.length) return;
    const next = await this.inspect(
      [...this.items, ...mods],
      mods.map((m) => m.id),
    );
    if (!next) return;
    this.selected = mods[0].id;
    if (
      review ||
      next.conflicts.some((e) => !this.byId.has(e.source_mod_id) || !this.byId.has(e.target_mod_id))
    )
      this.review = next;
    else this.commit(next);
  }
  async repair() {
    const next = await this.inspect(
      this.items,
      this.items.map((m) => m.id),
    );
    if (next) {
      if (next.conflicts.length) this.review = next;
      else this.commit(next);
    }
  }
  async resolve(keep: Entry, drop: Entry) {
    if (this.pending) return;
    const candidate = this.review ?? this.current;
    const index = candidate.items.findIndex((m) => m.id === drop.id);
    const pinned = candidate.items.map((m) =>
      m.id === keep.id && m.auto_added ? { ...m, auto_added: false } : m,
    );
    let items = without(pinned, candidate.edges, drop.id);
    if (!this.byId.has(keep.id) && this.byId.has(drop.id))
      items = reordered(
        items,
        items.findIndex((m) => m.id === keep.id),
        Math.min(index, items.length - 1),
      );
    const next = await this.inspect(items, []);
    if (next) {
      this.selected = keep.id;
      if (next.conflicts.length) this.review = next;
      else this.commit(next);
    }
  }
  previewRemoval(id: number) {
    this.selected = this.removal = id;
  }
  async remove() {
    if (this.pending || this.removal === null) return;
    const state = await this.inspect(this.remaining, []);
    if (state) this.commit(state);
  }
}
