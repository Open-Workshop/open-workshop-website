import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icons } from '../../../src/lib/ui/icons.ts';
import { iconFrame } from '../../../src/lib/ui/icon-motion.ts';

test('icon tracks have compatible geometry and finite intermediate frames', () => {
  for (const [name, { parts, ms }] of Object.entries(icons)) {
    for (const part of parts) {
      if (part.at) {
        assert.equal(part.at[0], 0, name);
        assert.ok(
          part.at.every((t, i, keys) => t <= 1 && (!i || keys[i - 1] < t)),
          name,
        );
        for (const track of Object.values(part)) {
          if (Array.isArray(track)) assert.equal(track.length, part.at.length, name);
        }
      }
      if (Array.isArray(part.d)) {
        const commands = part.d.map((path) => path.replace(/-?\d+(?:\.\d+)?/g, '#'));
        assert.equal(new Set(commands).size, 1, name);
      }
      for (let f = 0; f <= 60; f++) {
        const frame = iconFrame(part, f / 60, ms);
        assert.ok(frame.opacity >= 0 && frame.opacity <= 1, name);
        assert.doesNotMatch(frame.d + (frame.transform ?? ''), /NaN|Infinity|undefined/, name);
      }
    }
  }
});

test('each grid column translates as one rigid strip by exactly one row', () => {
  const { parts, ms } = icons.grid;
  assert.equal(parts.length, 2);
  for (const column of parts) {
    const path = iconFrame(column, 0, ms).d;
    const rows = [...path.matchAll(/M[\d.]+ (-?\d+)H/g)].map((match) => Number(match[1]));
    assert.deepEqual(rows, [-8, 3, 14]);
    for (let f = 1; f <= 60; f++) {
      const frame = iconFrame(column, f / 60, ms);
      assert.equal(frame.d, path);
      if (frame.transform) assert.match(frame.transform, /^translate\(0 [\d.]+\)$/);
    }
    assert.equal(iconFrame(column, 1, ms).transform, 'translate(0 11)');
  }
});

test('stateful controls hold a distinct end pose, success feedback is separate from clicks', () => {
  for (const name of ['expand', 'menu', 'grip', 'sort-desc']) {
    const { parts, ms } = icons[name];
    assert.notDeepEqual(
      parts.map((p) => iconFrame(p, 0, ms)),
      parts.map((p) => iconFrame(p, 1, ms)),
    );
  }
  for (const name of ['copy', 'check', 'up', 'down']) assert.equal(icons[name].trigger, 'success');
  for (const brand of ['yandex', 'google', 'steam']) assert.equal(icons[brand], undefined);
});
