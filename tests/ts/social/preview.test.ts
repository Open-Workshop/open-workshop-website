import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coverUrl,
  previewHtml,
  previewTarget,
  previewUrl,
  publicPreview,
  socialResponse,
} from '../../../src/lib/server/link-preview.server.ts';

const cfg = {
  managerInternal: 'https://manager.test',
  storage: 'https://storage.test',
  requestTimeoutMs: 1500,
};
const origin = 'https://workshop.test';
const target = previewTarget('/mod/36')!;
const resource = {
  type: 'logo',
  owner_id: 36,
  owner_type: 'mods',
  url: cfg.storage + '/download/resource/mods/36/123.webp',
};
const item = {
  id: 36,
  name: 'Demo "A" <script>',
  short_description: '[b]Public[/b] & safe',
  adult: false,
  public: 0,
  condition: 'published',
  resources: [resource],
};
const get =
  (data: unknown): typeof fetch =>
  async () =>
    Response.json(data);

test('allow lists only public preview page routes and keeps build selection', async () => {
  for (const page of [
    '/mod/1/edit',
    '/mod/36/download',
    '/api',
    '/mod/0',
    '/user/2',
    '/game/2147483648',
    '//evil.test/',
    '/mod/36/../2',
    '/mod/3abc',
  ])
    assert.equal(previewTarget(page), null);
  const catalog = await publicPreview(previewTarget('/')!, cfg, 'ru', async () =>
    assert.fail('catalog should not need a session or API'),
  );
  assert.ok(catalog?.title.includes('Open Workshop'));
  const query = new URLSearchParams('version=36&build=36&token=secret');
  assert.equal(previewUrl(origin, target, query), origin + '/mod/36?version=36&build=36');
  assert.equal(previewUrl(origin, target, new URLSearchParams('build=4')), origin + '/mod/36');
  assert.equal(new URL(coverUrl(origin, target)).searchParams.get('page'), '/mod/36');
});
test('fetches public metadata anonymously and escapes titles, URLs and BBCode', async () => {
  const data = await publicPreview(target, cfg, 'ru', async (input, init) => {
    assert.equal(
      input,
      cfg.managerInternal + '/mods/36?include=short_description&include=resources',
    );
    assert.equal(new Headers(init?.headers).get('cookie'), null);
    assert.equal(init?.redirect, 'error');
    return Response.json(item);
  });
  assert.equal(data?.logo, resource.url);
  const html = previewHtml(data!, origin + '/mod/36?version=36&build=36', coverUrl(origin, target));
  assert.match(html, /og:title" content="Demo &quot;A&quot; &lt;script&gt;/);
  assert.match(html, /Public &amp; safe/);
  assert.match(html, /version=36&amp;build=36/);
  assert.doesNotMatch(html, /<script|\[b\]|storage.test/);
});
test('private, unlisted, unpublished and age-restricted content stays hidden', async () => {
  for (const patch of [
    { public: 1 },
    { public: 2 },
    { adult: true },
    { adult: undefined },
    { condition: 'draft' },
    { condition: undefined },
    { id: 7 },
  ]) {
    assert.equal(await publicPreview(target, cfg, 'en', get({ ...item, ...patch })), null);
  }
  assert.equal(
    await publicPreview(target, cfg, 'ru', async () => new Response(null, { status: 403 })),
    null,
  );
  assert.equal(
    await publicPreview(previewTarget('/game/36')!, cfg, 'ru', get({ ...item, condition: 1 })),
    null,
  );
  assert.equal(
    (await publicPreview(previewTarget('/game/36')!, cfg, 'ru', get({ ...item, condition: 0 })))
      ?.title,
    item.name,
  );
  assert.equal(
    (
      await publicPreview(
        previewTarget('/modpack/36')!,
        cfg,
        'ru',
        get({ ...item, condition: undefined }),
      )
    )?.title,
    item.name,
  );
});
test('only accepts local logo images owned by the requested entity', async () => {
  for (const patch of [
    { owner_id: 35 },
    { owner_type: 'games' },
    { type: 'screenshot' },
    { url: 'http://localhost/private' },
    { url: resource.url + '?key=x' },
    { url: cfg.storage + '/download/resource/mods/36/../99/123.webp' },
    { url: cfg.storage + '/download/archive/mods/36/main.zip' },
  ]) {
    assert.equal(
      (
        await publicPreview(
          target,
          cfg,
          'en',
          get({ ...item, resources: [{ ...resource, ...patch }] }),
        )
      )?.logo,
      null,
    );
  }
});

test('social documents contain metadata only and never render the application', async () => {
  const url = new URL(origin + '/mod/36?version=36&build=36&token=secret');
  const settings = { ...cfg, origin };
  const res = await socialResponse(url, 'GET', settings, 'ru', get(item));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('vary')!, /User-Agent/);
  assert.equal(res.headers.has('set-cookie'), false);
  const html = await res.text();
  assert.match(html, /<body><\/body>/);
  assert.match(html, /og:image/);
  assert.doesNotMatch(html, /<script|<a |secret|download|rybbit/);
  assert.equal(await (await socialResponse(url, 'HEAD', settings, 'ru', get(item))).text(), '');
  assert.equal(
    (await socialResponse(url, 'GET', settings, 'ru', get({ ...item, adult: true }))).status,
    404,
  );
  for (const [path, method] of [
    ['/mod/36/edit', 'GET'],
    ['/mod/36/download', 'GET'],
    ['/mod/36', 'POST'],
    ['/mod/36/__data.json', 'GET'],
  ]) {
    assert.equal(
      (
        await socialResponse(new URL(origin + path), method, settings, 'ru', async () =>
          assert.fail('never reach Manager'),
        )
      ).status,
      403,
    );
  }
});
