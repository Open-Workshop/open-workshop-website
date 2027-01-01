import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitView, transformView } from '../../../src/lib/ui/canvas.ts';

test('fit centres the graph, including very large packs, without stretching small graphs', () => {
  assert.deepEqual(fitView(800, 600, 400, 200), { x: -200, y: -100, scale: 1 });
  assert.deepEqual(fitView(800, 600, 1600, 400), { x: -400, y: -100, scale: 0.5 });
  assert.deepEqual(fitView(800, 600, 2400, 12000), { x: -60, y: -300, scale: 0.05 });
});

test('pan and cursor zoom keep the grabbed point under the pointer', () => {
  const view = { x: -200, y: -100, scale: 1 };
  const cursor = { x: 90, y: -60 };
  const zoomed = transformView(view, 2, cursor);
  assert.deepEqual(zoomed, { x: -490, y: -140, scale: 2 });
  assert.deepEqual(transformView(zoomed, 1, cursor), view);
  assert.deepEqual(transformView(view, 1, cursor, { x: 30, y: 0 }), { x: -260, y: -40, scale: 1 });
});

test('pinching also pans when the midpoint of the fingers moves', () => {
  const view = { x: 80, y: -100, scale: 0.5 };
  const from = { x: -30, y: -15 };
  const to = { x: 10, y: 5 };
  const result = transformView(view, 1.5, from, to);
  assert.deepEqual(result, { x: 340, y: -250, scale: 1.5 });
  assert.deepEqual(transformView(result, 0.5, to, from), view);
});
