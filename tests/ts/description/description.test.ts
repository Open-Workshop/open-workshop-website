import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toHtml } from '../../../src/lib/description-codec.js';
import { renderDescription } from '../../../src/lib/server/description.server.ts';

test('preserves existing BBCode blocks and inline formatting', () => {
  assert.equal(toHtml('[b]Bold[/b]', false), '<p><strong>Bold</strong></p>');
  assert.equal(
    toHtml('[quote=Cat]Hello[/quote]', false),
    '<blockquote><p><strong>Cat</strong></p><p>Hello</p></blockquote>',
  );
  assert.equal(
    toHtml('[list]\n[*] first\n[*] [b]second[/b]\n[/list]', false),
    '<ul><li>first</li><li><strong>second</strong></li></ul>',
  );
  assert.match(toHtml('[code]\nif a < b:\n  print(a)\n[/code]', false), /&lt;/);
});
test('renders rich short descriptions including encoded URLs and images', () => {
  const value = renderDescription(
    '[url=https%3A%2F%2Fexample.com%2Fpage][img]https://example.com/image.png[/img][/url]',
    true,
  );
  assert.match(value, /href="https:\/\/example\.com\/page"/);
  assert.match(value, /src="https:\/\/example\.com\/image\.png"/);
});
test('escapes literal markup in tables', () => {
  const value = toHtml('[table]\n[tr][td]<b>text</b>[/td][/tr]\n[/table]', false);
  assert.match(value, /<td>&lt;b&gt;text&lt;\/b&gt;<\/td>/);
});
