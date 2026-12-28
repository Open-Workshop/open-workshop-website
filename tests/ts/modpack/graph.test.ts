import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  branch,
  bytes,
  conflictBatches,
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
test('every potential conflict is checked within the Manager request limit', () => {
  for (const n of [0, 1, 2, 89, 90, 91, 180, 181]) {
    const ids = Array.from({ length: n }, (_, i) => i);
    const batches = [...conflictBatches(ids)];
    assert.ok(batches.every((b) => b.length <= 90));
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        assert.ok(batches.some((b) => b.includes(i) && b.includes(j)));
  }
});
