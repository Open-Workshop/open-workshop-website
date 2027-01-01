import { Graph, alg } from '@dagrejs/graphlib';
import type { Entry, Edge } from './graph.ts';

const width = 246,
  height = 66,
  gapX = 68,
  gapY = 92;
const stepX = width + gapX,
  stepY = height + gapY;
type Node = { item: Entry; x: number; y: number; width: number; height: number };

// Keep every card on the same grid. The clear gutters are routing channels,
// even when a high fan-in layer is wrapped over several rows.
export function diagramFor(items: Entry[], edges: Edge[]) {
  const g = new Graph();
  const byId = new Map(items.map((item) => [String(item.id), item]));
  for (const key of byId.keys()) g.setNode(key);
  for (const { source_mod_id: a, target_mod_id: b } of edges)
    if (a !== b && byId.has(String(a)) && byId.has(String(b))) g.setEdge(String(a), String(b));
  const layers = new Map<number, Entry[]>();
  const rank = new Map<string, number>();
  // Tarjan emits strongly connected components in reverse topological order.
  // A cycle shares one rank and doesn't force endless additional rows.
  for (const component of alg.tarjan(g)) {
    let depth = 0;
    for (const id of component)
      for (const to of g.successors(id) ?? [])
        if (rank.has(to)) depth = Math.max(depth, 1 + rank.get(to)!);
    for (const id of component) rank.set(id, depth);
  }
  for (const [id, item] of byId) {
    const level = g.nodeEdges(id)?.length ? rank.get(id)! : -1;
    if (!layers.has(level)) layers.set(level, []);
    layers.get(level)!.push(item);
  }
  const cap = Math.max(3, Math.ceil(Math.sqrt(items.length)));
  const rows: Entry[][] = [];
  for (const level of [...layers.keys()].sort((a, b) => b - a)) {
    const layer = layers.get(level)!;
    const columns = Math.ceil(layer.length / Math.ceil(layer.length / cap));
    for (let i = 0; i < layer.length; i += columns) rows.push(layer.slice(i, i + columns));
  }
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const w = columns * stepX,
    h = Math.max(1, rows.length) * stepY;
  // Narrow trees can use the outside gutters for all multi-row edges.
  const centered =
    columns <= 2 ||
    (rows.length <= 2 && !g.edges().some(({ v, w }) => rank.get(v) === rank.get(w)));
  const nodes = rows.flatMap((row, r) =>
    row.map((item, c) => ({
      item,
      x:
        (c +
          0.5 +
          (centered ? (columns - row.length) / 2 : Math.floor((columns - row.length) / 2))) *
        stepX,
      y: (r + 0.5) * stepY,
      width,
      height,
    })),
  );
  const placed = new Map(nodes.map((node) => [String(node.item.id), node]));
  const lines = g.edges().map(({ v, w }) => {
    const a = placed.get(v)!,
      b = placed.get(w)!;
    return { id: a.item.id, target: b.item.id, path: connect(a, b, columns) };
  });
  return { nodes, lines, w, h };
}

// Every line enters a target through the same port. Long connections use
// fixed vertical channels that always pass between columns.
function connect(a: Node, b: Node, columns: number) {
  const x = b.x,
    y = b.y - height / 2;
  const start = a.y + height / 2;
  const d = ['M', a.x, start];
  const lane = columns <= 3 ? 0 : ((b.item.id % 7) - 3) * 6;
  if (b.y - a.y === stepY) {
    d.push('V', start + gapY / 2 + lane, 'H', x);
  } else {
    // All rows have the same column boundaries when wrapped (see diagramFor).
    const column = columns <= 2 ? (x < (columns * stepX) / 2 ? 0 : columns) : Math.round(x / stepX);
    const trunk = column * stepX + (column === columns ? -1 : 1) * (9 + (b.item.id % 5) * 4);
    d.push('V', start + gapY / 2 + lane, 'H', trunk, 'V', y - gapY / 2 + lane, 'H', x);
  }
  d.push('V', y, 'm', -4, -6, 'l', 4, 6, 4, -6);
  return d.join(' ');
}
