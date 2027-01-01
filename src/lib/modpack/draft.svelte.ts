import { releases } from '#lib/builds/files.ts';
import type { CatalogCard } from '#lib/api/types.ts';
import { managerClient, checked } from '#lib/api/browser.ts';
import { fallbackImage } from '#lib/config.ts';
import { canShowAdult } from '#lib/age.ts';
import {
  chunks,
  sameComposition,
  connections,
  reachable,
  reordered,
  without,
  type Entry,
  type Edge,
  type Composition,
} from './graph.ts';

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
  if (!items.length) return empty();
  const members = new Map(items.map((item) => [item.id, { ...item }]));
  const mod_ids = items.filter((m) => !m.build_id).map((m) => m.id);
  const build_ids = items.flatMap((m) => (m.build_id ? [m.build_id] : []));
  const report = checked(
    await client.POST('/mods/build/check', {
      body: {
        game_id,
        build_ids,
        mod_ids,
        resolve: !!roots.length || !!mod_ids.length,
        sort: !!roots.length,
      },
      signal,
    }),
  )!;
  const nodes = report.nodes ?? [];
  const byBuild = new Map(nodes.map((n) => [n.build_id, n.mod_id]));
  const edges: Edge[] = (report.edges ?? []).map((e) => ({
    source_mod_id: byBuild.get(e.build_id)!,
    target_mod_id: byBuild.get(e.target_build_id)!,
  }));
  const missing = new Map<number, Entry>();
  const conflicts: Edge[] = [];
  const issues: string[] = [];
  for (const problem of report.errors) {
    const source = byBuild.get(Number(problem.build_id)),
      target = Number(problem.target_mod_id);
    if (problem.code === 'CONFLICT' && source && target && members.has(target))
      conflicts.push({ source_mod_id: source, target_mod_id: target });
    else if (problem.code === 'MISSING_DEPENDENCY' && Array.isArray(problem.alternatives)) {
      for (const rule of problem.alternatives) {
        const id = rule.target_mod_id;
        if (members.has(id)) issues.push('INCOMPATIBLE');
        else
          missing.set(id, {
            id,
            name: '',
            logo: fallbackImage,
            auto_added: true,
            sizeDirect: null,
            adult: false,
          });
      }
    } else issues.push(String(problem.code));
  }
  if (report.status === 'invalid' && !conflicts.length && !missing.size && !issues.length)
    issues.push('INVALID');
  if (report.status === 'incomplete' || report.incomplete_search) issues.push('INCOMPLETE');
  const more = nodes.filter((n) => !members.has(n.mod_id)).map((n) => n.mod_id);
  for (const batch of chunks([...new Set([...more, ...missing.keys()])], 50)) {
    const result = checked(
      await client.GET('/mods', {
        params: {
          query: {
            ids: batch,
            page_size: 50,
            adult: -1,
            show_not_public: true,
            include: ['resources'],
          },
        },
        signal,
      }),
    )!;
    for (const mod of result.items) {
      const entry: Entry = {
        id: mod.id,
        name: mod.name,
        auto_added: true,
        sizeDirect: mod.size_direct ?? null,
        adult: mod.adult,
        logo:
          mod.adult && !canShowAdult(false, mod.public)
            ? fallbackImage
            : (mod.resources?.find((r) => r.type === 'logo')?.url ?? fallbackImage),
      };
      if (missing.has(mod.id)) missing.set(mod.id, entry);
      else members.set(mod.id, entry);
    }
  }
  const tags = new Map(report.tags?.map((t) => [t.id, t]));
  for (const n of nodes) {
    const entry = members.get(n.mod_id);
    if (!entry) throw new Error('Unavailable build');
    Object.assign(entry, {
      build_id: n.build_id,
      filename: n.filename,
      version_name: n.version_name,
      buildTags: n.tag_ids.flatMap((id) => tags.get(id) ?? []),
      sizeDirect: n.size_direct ?? entry.sizeDirect,
    });
  }
  const next =
    nodes.length === members.size
      ? nodes.map((n) => members.get(n.mod_id)!)
      : [...members.values()];
  const installSeparately: Record<string, string> = {};
  const warnings: string[] = [];
  for (const warning of report.warnings) {
    if (
      warning.code === 'INSTALL_SEPARATELY' &&
      typeof warning.target_mod_id === 'number' &&
      typeof warning.name === 'string'
    ) {
      installSeparately[warning.target_mod_id] = warning.name;
    } else {
      warnings.push(String(warning.code));
    }
  }
  if (report.status === 'choice') warnings.push('CHOICE');
  return {
    items: next,
    edges,
    conflicts,
    missing: [...missing.values()],
    issues,
    warnings,
    installSeparately,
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
    entries: import('#lib/api/types.ts').M['ModpackModRead'][],
    cards: CatalogCard[],
    timeout = 10000,
  ) {
    this.timeout = timeout;
    this.stop();
    this.game = game;
    const available = new Map(cards.map((m) => [m.id, m]));
    const items = entries.map(
      ({ mod_id: id, build_id, filename, version_name, size_direct, auto_added }) => {
        const card = available.get(id);
        return card
          ? {
              ...present(card, auto_added),
              build_id,
              filename,
              version_name,
              sizeDirect: size_direct ?? card.sizeDirect,
            }
          : {
              id,
              build_id,
              filename,
              version_name,
              name: '#' + id,
              logo: fallbackImage,
              sizeDirect: null,
              adult: false,
              auto_added,
            };
      },
    );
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
  versions(id: number, signal: AbortSignal) {
    return releases(this.client(), id, false, signal);
  }
  async chooseFile(id: number, build_id: number) {
    if (this.pending || this.removal !== null) return;
    const items = this.items.map((m) => (m.id === id ? { ...m, build_id } : m));
    const next = await this.inspect(items, []);
    if (next) this.commit(next);
  }
  blocked = $derived(
    this.changed &&
      (this.failed ||
        this.items.some((m) => !m.build_id) ||
        !!this.current.issues?.length ||
        this.current.missing.length > 0 ||
        this.current.conflicts.length > 0),
  );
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
    if (items !== this.items) {
      this.commit({ ...this.current, items });
      void this.retry();
    }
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
