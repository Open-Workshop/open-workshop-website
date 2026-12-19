import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.env.OW_FIXTURE_DIR;
if (!directory) throw new Error('OW_FIXTURE_DIR required');
const source = JSON.parse(readFileSync(join(directory, 'source.json'), 'utf8'));
const logo = (id) =>
  existsSync(join(directory, 'logos', id + '.webp'))
    ? 'http://127.0.0.1:6672/logos/' + id + '.webp'
    : 'http://127.0.0.1:6671/assets/images/image-not-found.webp';
const resource = (id, owner_type = 'mods') => ({
  id,
  owner_type,
  owner_id: id,
  type: 'logo',
  sort_order: 0,
  url: logo(id),
});
const game = {
  ...source.detail.game,
  id: 2,
  name: 'RimWorld',
  type: 'game',
  source: 'steam',
  mods_count: source.mods.length,
  mods_downloads: 93000,
  resources: [{ ...resource(3, 'games'), owner_id: 2 }],
};
const mods = source.mods.map((mod) => ({
  ...mod,
  resources: [resource(mod.id)],
  dependencies: { count: 0, items: [] },
  created_at: '2025-03-16T15:00:00Z',
  file_updated_at: '2026-03-01T10:00:00Z',
  updated_at: '2026-03-05T10:00:00Z',
}));
const pack = {
  id: 1,
  name: 'RimWorld · Vanilla Expanded',
  source: 'local',
  public: 0,
  adult: false,
  downloads: 324,
  rating: 90,
  votes_count: 10,
  game_id: 2,
  game,
  short_description: 'A collection of RimWorld mods.',
  description: 'A collection of essential mods.',
  authors: { 17: { owner: true } },
  resources: [resource(3, 'modpacks')],
  tags: [],
};
const user = {
  id: 17,
  username: 'Workshop author',
  about: '[b]RimWorld[/b] mod author.',
  avatar_url: '',
  grade: 'Моддер',
  comments: 23,
  author_mods: 5,
  registration_date: '2022-10-11T00:00:00Z',
  rating: 92,
  votes_count: 22,
  mute: false,
};
const tagList = [
  { id: 1, name: 'Gameplay', game_id: 2 },
  { id: 2, name: 'Interface', game_id: 2 },
  { id: 3, name: '1.6', game_id: 2, group: { id: 1, name: 'Версии', game_id: 2 } },
];
const right = (value) => ({
  value,
  reason: value ? 'OK' : 'Войдите',
  reason_code: value ? 'allowed' : 'unauthorized',
});
const profileEdit = ['nickname', 'description', 'avatar', 'grade', 'mute', 'password', 'rights'];
const entityEdit = [
  'title',
  'description',
  'short_description',
  'screenshots',
  'new_version',
  'authors',
  'tags',
  'dependencies',
  'genres',
];
function list(items, url) {
  const search = (
    url.searchParams.get('name') ??
    url.searchParams.get('username') ??
    ''
  ).toLowerCase();
  const ids = url.searchParams.getAll('ids').map(Number);
  const filtered = items.filter(
    (item) =>
      (!ids.length || ids.includes(item.id)) &&
      (!search || (item.name ?? item.username ?? '').toLowerCase().includes(search)),
  );
  const sort = url.searchParams.get('sort');
  if (sort) {
    const field = sort.replace(/^-/, '');
    const direction = sort.startsWith('-') ? -1 : 1;
    filtered.sort(
      (a, b) =>
        direction *
        (typeof a[field] === 'number' && typeof b[field] === 'number'
          ? a[field] - b[field]
          : String(a[field] ?? '').localeCompare(String(b[field] ?? ''))),
    );
  }
  const page = Number(url.searchParams.get('page') ?? 0),
    page_size = Number(url.searchParams.get('page_size') ?? 10);
  return {
    items: filtered.slice(page * page_size, (page + 1) * page_size),
    pagination: {
      page,
      page_size,
      offset: page * page_size,
      total: filtered.length,
      has_next: (page + 1) * page_size < filtered.length,
      has_previous: page > 0,
    },
  };
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:6672'),
    path = url.pathname,
    auth = (req.headers.cookie ?? '').includes('userID=17');
  res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:6671');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const send = (data, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (path.startsWith('/logos/')) {
    const name = path.slice(7);
    if (!/^\d+\.webp$/.test(name)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'image/webp' });
    res.end(readFileSync(join(directory, 'logos', name)));
    return;
  }
  const body = await new Promise((resolve) => {
    let text = '';
    req.on('data', (data) => (text += data));
    req.on('end', () => {
      try {
        resolve(JSON.parse(text));
      } catch {
        resolve(null);
      }
    });
  });
  const context = { authenticated: auth, owner_id: auth ? 17 : -1 };
  if (path === '/status')
    return send({ heartbeatList: { 1: [{ status: 1 }] }, uptimeList: { '1_24': 0.999 } });
  if (path === '/context') return send(context);
  if (['/mod', '/modpack', '/game'].includes(path) && req.method === 'PUT')
    return send({ ...context, add: right(auth), anonymous_add: right(false) });
  if (/^\/(mod|modpack|game)\/\d+$/.test(path))
    return send({
      ...context,
      info: right(true),
      catalog: right(true),
      download: right(true),
      delete: right(auth),
      edit: Object.fromEntries(entityEdit.map((key) => [key, right(auth)])),
    });
  if (/^\/profile\/\d+$/.test(path))
    return send({
      ...context,
      info: { public: right(true), meta: right(auth) },
      edit: Object.fromEntries(profileEdit.map((key) => [key, right(auth)])),
      vote_for_reputation: right(auth),
      write_comments: right(auth),
      set_reactions: right(auth),
      delete: right(auth),
    });
  if (path === '/games') return send(list([game], url));
  if (path === '/games/2') return send(game);
  if (path === '/mods/feed')
    return send({
      count: mods.length,
      size_direct: { min: 0, max: 1000000000 },
      size_torrent: { min: 0, max: 1000000000 },
      size_unpacked: { min: 0, max: 1000000000 },
      tag_groups: [],
    });
  if (path === '/mods/build/dependencies/missing' || path === '/mods/build/conflicts')
    return send({ nodes: [], edges: [] });
  if (path === '/mods' && req.method === 'GET') return send(list(mods, url));
  if (/^\/mods\/\d+$/.test(path)) {
    const id = Number(path.split('/').pop()),
      mod = mods.find((m) => m.id === id);
    if (!mod) return send({ detail: 'Not found' }, 404);
    if (req.method === 'PATCH') {
      Object.assign(mod, body);
      return send(mod);
    }
    return send({
      ...(id === source.detail.id ? source.detail : {}),
      ...mod,
      resources:
        id === 3
          ? [
              ...mod.resources,
              { ...resource(137), id: 1000001, owner_id: id, type: 'screenshot', sort_order: 1 },
            ]
          : mod.resources,
      game,
      authors: { 17: { owner: true } },
      tags: tagList,
      conflicts: { count: 0, items: [] },
      dependencies: { count: 0, items: [] },
    });
  }
  if (path === '/modpacks') return send(list([pack], url));
  if (path === '/modpacks/1') return send(pack);
  if (path === '/modpacks/1/mods')
    return send({
      modpack_id: 1,
      items: mods
        .slice(0, 4)
        .map((mod, sort_order) => ({ mod_id: mod.id, sort_order, auto_added: false })),
    });
  if (path === '/resources') return send(list([], url));
  if (path === '/tags') return send(list(tagList, url));
  if (path === '/tag-groups') return send(list([{ id: 1, name: 'Версии', game_id: 2 }], url));
  if (path === '/genres')
    return send(
      list(
        [
          { id: 1, name: 'Стратегия' },
          { id: 2, name: 'Симулятор' },
        ],
        url,
      ),
    );
  if (path === '/rights-sets')
    return send(list([{ id: 1, name: 'Default', permissions: '', is_default: true }], url));
  if (path === '/games/2/mod-moderators') return send(list([], url));
  if (path === '/profiles') return send(list([user], url));
  if (/^\/profiles\/\d+$/.test(path)) {
    if (req.method === 'PATCH') Object.assign(user, body);
    return send({
      general: user,
      rights: auth
        ? {
            admin: true,
            rights_set_id: 1,
            effective_rights_set_id: 1,
            permissions_override: '',
            permissions: '',
          }
        : null,
      private: auth ? { google: true, yandex: false } : null,
    });
  }
  if (/^\/profiles\/\d+\/rating\/history$/.test(path))
    return send(
      list(
        [
          {
            id: 1,
            target_type: 'mod',
            target_id: 3,
            target_name: 'Harmony',
            previous_value: 0,
            value: 1,
            reputation_delta: 1,
            mod_delta: 1,
            created_at: '2026-12-01T12:00:00Z',
          },
        ],
        url,
      ),
    );
  if (/^\/(mods|modpacks|profiles)\/\d+\/rating$/.test(path))
    return send({ rating: 95, votes_count: 24, mod_id: 3, modpack_id: 1, profile_id: 17 });
  if (path === '/mods/3/download-url')
    return send(
      {
        mod_id: 3,
        download_url: 'http://127.0.0.1:6672/archive.tar.zst',
        filename: 'Harmony.tar.zst',
      },
      201,
    );
  if (path === '/archive.tar.zst') {
    res.writeHead(200, {
      'content-type': 'application/zstd',
      'content-disposition': 'attachment; filename="Harmony.tar.zst"',
    });
    res.end('fixture');
    return;
  }
  if (path === '/sessions' && req.method === 'POST') {
    res.setHeader('Set-Cookie', 'userID=17; Path=/; SameSite=Lax');
    return send({ authenticated: true }, 201);
  }
  if (path === '/sessions/current' && req.method === 'DELETE') {
    res.setHeader('Set-Cookie', 'userID=; Max-Age=0; Path=/');
    return send({}, 200);
  }
  console.log('Unhandled fixture route', req.method, path);
  send({ detail: 'Fixture route not found: ' + path }, 404);
});
server.listen(6672, '127.0.0.1', () => console.log('Mock API up'));
