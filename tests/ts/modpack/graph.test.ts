import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagramFor } from '../../../src/lib/modpack/layout.ts';
import {
  branch,
  bytes,
  sameComposition,
  connections,
  reachable,
  reordered,
  without,
  type Entry,
} from '../../../src/lib/modpack/graph.ts';

function mod(id: number, auto_added = false): Entry {
  return { id, auto_added, adult: false, name: String(id), sizeDirect: id * 10, logo: '' };
}
const edge = (source_mod_id: number, target_mod_id: number) => ({ source_mod_id, target_mod_id });
const ids = (items: Entry[]) => items.map((m) => m.id);

test('related mods include shared parents and siblings but not unrelated roots', () => {
  const items = [mod(1), mod(2), mod(3, true), mod(4, true), mod(5, true), mod(6)];
  const edges = [edge(1, 3), edge(1, 4), edge(2, 3), edge(2, 5)];
  const view = branch(items, edges, 1);
  assert.deepEqual(ids(view.items), [1, 2, 3, 4, 5]);
  assert.deepEqual([...view.shared], [3]);
  const remaining = without(items, edges, 1);
  assert.deepEqual(ids(remaining), [2, 3, 5, 6]);
  assert.equal(bytes(items) - bytes(remaining), 50);
});
test('removing a root prunes exclusive transitive cycles but keeps manual mods and unrelated autos', () => {
  const items = [mod(1), mod(2, true), mod(3, true), mod(4), mod(5, true)];
  const edges = [edge(1, 2), edge(2, 3), edge(3, 2), edge(3, 4)];
  assert.deepEqual([...reachable(connections(edges), [1])], [1, 2, 3, 4]);
  assert.deepEqual(ids(without(items, edges, 1)), [4, 5]);
  assert.deepEqual(ids(without(items, [...edges, edge(4, 3)], 1)), [2, 3, 4, 5]);
});
test('reordering is immutable, including when moving filtered rows', () => {
  const items = [mod(1), mod(2, true), mod(3)];
  const result = reordered(items, 2, 0);
  assert.deepEqual(ids(result), [3, 1, 2]);
  assert.equal(result[2].auto_added, true);
  assert.deepEqual(ids(items), [1, 2, 3]);
  assert.equal(reordered(items, 0, -1), items);
});
test('changing only a pinned build counts as a draft change', () => {
  const original = [{ ...mod(1), build_id: 12 }];
  assert.equal(sameComposition(original, [{ ...mod(1), build_id: 13 }]), false);
  assert.equal(
    sameComposition(
      original,
      original.map((v) => ({ ...v })),
    ),
    true,
  );
});

test('large assemblies route shared dependencies around all card interiors', () => {
  const items = Array.from({ length: 137 }, (_, i) => mod(i + 1));
  const edges = [
    ...items.slice(1, 111).map((m) => edge(m.id, 1)),
    ...items.slice(5, 70).map((m) => edge(m.id, 2)),
    edge(2, 3),
  ];
  const { lines, nodes, w, h } = diagramFor(items, edges);
  assert.equal(lines.length, 176);
  assert.equal(nodes.length, 137);
  assert.ok(w < 3 * h && h < 3 * w);
  for (const line of lines) {
    const from = nodes.find((n) => n.item.id === line.id)!,
      to = nodes.find((n) => n.item.id === line.target)!;
    const tokens = line.path.split(' ');
    assert.equal(tokens.shift(), 'M');
    let x = Number(tokens.shift()),
      y = Number(tokens.shift());
    assert.equal(x, from.x);
    assert.equal(y, from.y + from.height / 2);
    while (tokens.length && tokens[0] !== 'm') {
      const cmd = tokens.shift();
      const xx = cmd === 'H' ? Number(tokens.shift()) : x,
        yy = cmd === 'V' ? Number(tokens.shift()) : y;
      assert.ok(cmd === 'H' || cmd === 'V');
      assert.ok(xx >= 0 && xx <= w && yy >= 0 && yy <= h);
      for (const node of nodes) {
        assert.ok(
          Math.min(x, xx) >= node.x + node.width / 2 ||
            Math.max(x, xx) <= node.x - node.width / 2 ||
            Math.min(y, yy) >= node.y + node.height / 2 ||
            Math.max(y, yy) <= node.y - node.height / 2,
        );
      }
      x = xx;
      y = yy;
    }
    assert.equal(x, to.x);
    assert.equal(y, to.y - to.height / 2);
  }
});
test('a popular library does not make the entire pack part of every branch', () => {
  const items = Array.from({ length: 137 }, (_, i) => mod(i + 1));
  const edges = items.slice(1, 120).map((m) => edge(m.id, 1));
  edges.push(edge(121, 2), edge(2, 122), edge(122, 123));
  assert.deepEqual(ids(branch(items, edges, 2).items), [1, 2, 121, 122, 123]);
  assert.ok(branch(items, edges, 2).shared.has(1));
  assert.equal(branch(items, edges, 1).items.length, 121);
  assert.equal(diagramFor(items, edges).lines.length, edges.length);
});

test('a narrow tree centres single cards and bypasses the middle row on both sides', () => {
  const { nodes, lines, w } = diagramFor(
    [mod(1), mod(2), mod(3), mod(4)],
    [edge(1, 2), edge(1, 3), edge(1, 4), edge(2, 3)],
  );
  for (const card of nodes.slice(0, 2)) assert.equal(card.x, w / 2);
  const trunks = lines
    .filter((l) => l.id === 1 && l.target !== 2)
    .map((l) => Number(l.path.split(' H ')[1].split(' ')[0]));
  assert.equal(trunks.length, 2);
  assert.ok(Math.min(...trunks) < nodes[1].x - nodes[1].width / 2);
  assert.ok(Math.max(...trunks) > nodes[1].x + nodes[1].width / 2);
});

test('cycles stay routable, duplicate edges and unknown targets do not add phantom links', () => {
  const diagram = diagramFor(
    [mod(1), mod(2), mod(3)],
    [edge(1, 2), edge(1, 2), edge(2, 1), edge(1, 5)],
  );
  assert.equal(diagram.nodes.length, 3);
  assert.equal(diagram.lines.length, 2);
  assert.equal(diagram.nodes[0].y, diagram.nodes[1].y);
  assert.ok(diagram.nodes[0].y < diagram.nodes[2].y);
});
