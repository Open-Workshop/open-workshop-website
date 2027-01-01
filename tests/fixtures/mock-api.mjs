import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const directory = process.env.OW_FIXTURE_DIR;
if (!directory) throw new Error('OW_FIXTURE_DIR required');
const source = JSON.parse(readFileSync(join(directory, 'source.json'), 'utf8'));
const port = Number(process.env.OW_FIXTURE_PORT || 6672);
const site = process.env.OW_SITE_ORIGIN || 'http://127.0.0.1:6671';
const logo = (id) =>
  existsSync(join(directory, 'logos', id + '.webp')) &&
  statSync(join(directory, 'logos', id + '.webp')).size > 32
    ? 'http://127.0.0.1:6672/logos/' + id + '.webp'
    : 'http://127.0.0.1:6671/assets/images/image-not-found.svg';
const resource = (id, owner_type = 'mods') => ({
  id,
  owner_type,
  owner_id: id,
  type: 'logo',
  sort_order: 0,
  url: logo(id),
});
let genres = [
  { id: 1, name: 'strategy', language: 'en', translations: { ru: 'Стратегия', zh: '策略' } },
  { id: 2, name: 'simulation', language: 'en', translations: { ru: 'Симулятор', zh: '模拟' } },
];
const game = {
  ...source.detail.game,
  genres: [genres[0]],
  id: 2,
  name: 'RimWorld',
  type: 'game',
  source: 'steam',
  mods_count: source.mods.length,
  mods_downloads: 93000,
  resources: [{ ...resource(7000001, 'games'), id: 7000001, owner_id: 2 }],
};
function fileFor(mod, filename = mod.name + '.zip') {
  return {
    id: 100000 + mod.id,
    mod_id: mod.id,
    version_id: mod.id,
    version_name: '1.0.0',
    filename,
    status: 'published',
    pack_format: 'zip',
    size_direct: mod.size_direct,
    size_unpacked: mod.size_unpacked,
    size_torrent: mod.size_torrent,
    published_at: '2026-03-01T10:00:00Z',
    file_replaced_at: null,
    tag_ids: [],
    relations: [],
  };
}
const mods = source.mods.map((mod) => ({
  ...mod,
  resources: [
    resource(mod.id),
    ...(mod.resources ?? [])
      .filter(
        (r) => r.type !== 'logo' && existsSync(join(directory, 'logos', r.id + 10000000 + '.webp')),
      )
      .map((r) => ({ ...r, url: logo(r.id + 10000000) })),
  ],
  builds: [fileFor(mod)],
  created_at: '2025-03-16T15:00:00Z',
  file_replaced_at: null,
  file_published_at: '2026-03-01T10:00:00Z',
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
  resources: [{ ...resource(3, 'modpacks'), id: 7000002, owner_id: 1 }],
  tags: [],
};
const user = {
  id: 17,
  username: 'Workshop author',
  about: '[b]RimWorld[/b] mod author.',
  avatar_url: process.env.OW_ISSUE_FIXTURE === '1' ? logo(3) : '',
  grade: 'Моддер',
  comments: 23,
  author_mods: 5,
  registration_date: '2022-10-11T00:00:00Z',
  rating: 92,
  votes_count: 22,
  mute: false,
};
let groups = [
  {
    id: 1,
    name: 'Версии',
    language: 'ru',
    translations: { en: 'Versions', zh: '版本' },
    game_id: 2,
  },
];
let tagList = [
  { id: 1, name: 'Gameplay', language: 'en', translations: { zh: '玩法' }, game_id: 2 },
  { id: 2, name: 'Interface', language: 'en', game_id: 2 },
  { id: 3, name: '1.6', language: 'all', game_id: 2, group: groups[0] },
];
function updateTagNames(item, body) {
  const language = body.language ?? item.language;
  const translations = { ...item.translations, ...body.translations };
  Object.assign(item, body, {
    translations:
      language === 'all'
        ? {}
        : Object.fromEntries(
            Object.entries(translations).filter(([lang, value]) => lang !== language && value),
          ),
  });
}

if (process.env.OW_ISSUE_FIXTURE === '1') {
  tagList.push(
    ...Array.from({ length: 49 }, (_, i) => ({
      id: i + 4,
      name: 'Test tag ' + (i + 4),
      language: 'all',
      game_id: 2,
      group: groups[0],
    })),
  );
}

let nextId = 9000000;
let profileVote = -1;
let moderators = [];
const uploads = new Map();
const uploadedFiles = new Map();
const games = [game];
const packs = [pack];
const packItems = new Map();
const packRevisions = new Map();
const harmony = mods.find((m) => m.id === 3);
if (harmony) {
  harmony.resources.push({
    ...resource(3000001),
    id: 1000001,
    owner_id: 3,
    type: 'screenshot',
    sort_order: 1,
  });
  harmony.authors = { 17: { owner: true }, 99: { owner: false } };
}
const packEntries = mods.slice(0, 4).map((mod, sort_order) => ({
  mod_id: mod.id,
  build_id: mod.builds[0].id,
  available: true,
  sort_order,
  auto_added: false,
}));
const resources = () => [...mods, ...games, ...packs].flatMap((m) => m.resources);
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
  const author = url.searchParams.get('author_id');
  const adult = Number(url.searchParams.get('adult') ?? -1);
  const filtered = items.filter(
    (item) =>
      (adult === -1 || Number(Boolean(item.adult)) === adult) &&
      (!ids.length || ids.includes(item.id)) &&
      (!author || Boolean(item.authors?.[author])) &&
      (item.public == null ||
        item.public === 0 ||
        url.searchParams.get('show_not_public') === 'true' ||
        ids.length) &&
      (!url.searchParams.has('owner_id') ||
        item.owner_id === Number(url.searchParams.get('owner_id'))) &&
      (!url.searchParams.has('owner_type') ||
        item.owner_type === url.searchParams.get('owner_type')) &&
      (!search ||
        [item.name ?? item.username ?? '', ...Object.values(item.translations ?? {})].some(
          (value) => value?.toLowerCase().includes(search),
        )),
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
  res.setHeader('Access-Control-Allow-Origin', site);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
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
  if (path.startsWith('/uploaded/')) {
    const file = uploadedFiles.get(path);
    if (!file) return send({}, 404);
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(file);
    return;
  }
  if (path === '/transfer/upload') {
    const operation = uploads.get(url.searchParams.get('id'));
    if (!operation) return send({}, 404);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (operation.kind === 'mod_archive' && bytes.toString().startsWith('reject'))
      return send({ detail: 'Архив повреждён' }, 422);
    if (operation.kind === 'mod_archive') {
      const mod = mods.find((m) => m.id === operation.owner_id);
      mod.builds = [{ ...fileFor(mod, operation.filename), status: 'draft', published_at: null }];
    }
    if (operation.kind === 'resource_image')
      uploadedFiles.set('/uploaded/' + operation.resource_id, bytes);
    operation.status = 'completed';
    return send({}, 202);
  }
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
      ...(path.startsWith('/mod/') ? { sizes: right(auth) } : {}),
      delete: right(auth),
      publish_stub: right(auth),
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
  if (path === '/games') {
    if (req.method === 'POST') {
      const g = {
        id: nextId++,
        source: 'local',
        resources: [],
        tags: [],
        genres: [],
        authors: { 17: { owner: true } },
        ...body,
      };
      games.push(g);
      return send(g, 201);
    }
    return send(list(games, url));
  }
  if (/^\/games\/\d+$/.test(path)) {
    const g = games.find((x) => x.id === Number(path.split('/').pop()));
    if (!g) return send({}, 404);
    if (req.method === 'PATCH') Object.assign(g, body);
    return send({ ...g, tags: g.id === 2 ? tagList : [] });
  }
  if (path === '/mods/feed')
    return send({
      count: mods.length,
      size_direct: { min: 0, max: 1000000000 },
      size_torrent: { min: 0, max: 1000000000 },
      size_unpacked: { min: 0, max: 1000000000 },
      tag_groups: [],
    });
  if (path === '/mods/build/check') {
    const reachable = new Set([...body.build_ids.map((id) => id - 100000), ...body.mod_ids]);
    const edges = [],
      errors = [];
    for (const id of reachable) {
      for (const [parent, child] of [
        [1, 4],
        [5, 4],
        [5, 6],
        [6, 7],
      ]) {
        if (id !== mods[parent]?.id) continue;
        const target = mods[child].id;
        if (!reachable.has(target) && !body.resolve) {
          errors.push({
            code: 'MISSING_DEPENDENCY',
            build_id: 100000 + id,
            alternatives: [{ target_mod_id: target }],
          });
          continue;
        }
        reachable.add(target);
        edges.push({ build_id: 100000 + id, target_build_id: 100000 + target });
      }
    }
    if ([mods[0], mods[8]].every((m) => reachable.has(m?.id))) {
      errors.push({ code: 'CONFLICT', build_id: 100000 + mods[0].id, target_mod_id: mods[8].id });
    }
    const nodes = [...reachable].map((id) => {
      const mod = mods.find((m) => m.id === id);
      const {
        id: build_id,
        filename,
        version_name,
        version_id,
        size_direct,
        tag_ids,
      } = mod.builds[0];
      return { mod_id: id, build_id, filename, version_name, version_id, size_direct, tag_ids };
    });
    return send({ nodes, edges, errors, status: errors.length ? 'invalid' : 'ok', warnings: [] });
  }
  if (/^\/mods\/\d+\/uploads$/.test(path) && req.method === 'GET') return send(list([], url));
  if (/^\/mods\/\d+\/versions$/.test(path)) {
    const mod = mods.find((m) => m.id === Number(path.split('/')[2]));
    if (!mod) return send({}, 404);
    if (req.method === 'POST') {
      mod.version_name = body.name;
      return send({ id: mod.id, name: body.name }, 201);
    }
    const builds = structuredClone(mod.builds);
    if (mod.id === 3 && url.searchParams.get('editor') === 'true') {
      builds[0].relations.push({ warning: 'INACCESSIBLE_TARGET' });
      builds.push({
        ...builds[0],
        id: 9831,
        filename: 'old-harmony.zip',
        status: 'withdrawn',
        relations: [],
      });
    }
    return send({
      items: [
        {
          id: mod.id,
          mod_id: mod.id,
          name: mod.version_name ?? '1.0.0',
          builds,
          version_order: 1,
          status: 'published',
        },
      ],
      pagination: { next: null },
    });
  }
  if (path === '/mods') {
    if (req.method === 'POST') {
      const m = {
        id: nextId++,
        resources: [],
        downloads: 0,
        rating: 0,
        votes_count: 0,
        authors: { 17: { owner: true } },
        builds: [],
        ...body,
      };
      mods.push(m);
      return send(m, 201);
    }
    const independent = url.searchParams.get('independent') === 'true';
    return send(
      list(
        independent ? mods.filter((item) => ![mods[1], mods[5], mods[6]].includes(item)) : mods,
        url,
      ),
    );
  }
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
      resources: mod.resources,
      game,
      authors: mod.authors ?? { 17: { owner: true } },
      tags: tagList,
    });
  }
  if (path === '/modpacks') {
    if (req.method === 'POST') {
      if (!Number.isInteger(body.game_id) || body.game_id < 1)
        return send({ detail: 'A game is required.' }, 422);
      const p = {
        id: nextId++,
        resources: [],
        downloads: 0,
        rating: 0,
        votes_count: 0,
        authors: { 17: { owner: true } },
        tags: [],
        ...body,
      };
      packs.push(p);
      return send(p, 201);
    }
    return send(list(packs, url));
  }
  if (/^\/modpacks\/\d+$/.test(path)) {
    const p = packs.find((x) => x.id === Number(path.split('/').pop()));
    if (!p) return send({}, 404);
    if (req.method === 'PATCH') Object.assign(p, body);
    return send(p);
  }
  if (/^\/modpacks\/\d+\/mods$/.test(path)) {
    const id = Number(path.split('/')[2]);
    const items = id === 1 ? packEntries : (packItems.get(id) ?? []);
    const revision = packRevisions.get(id) ?? 0;
    if (req.method === 'PATCH') {
      if (body.revision !== revision) return send({ code: 'STALE_EDIT' }, 409);
      const old = new Map(items.map((item) => [item.mod_id, item]));
      for (const mid of body.remove) old.delete(mid);
      const moved = new Map();
      for (const change of [...body.add, ...body.update]) {
        const item = { ...old.get(change.mod_id), ...change, available: true };
        if (change.sort_order != null) {
          old.delete(change.mod_id);
          moved.set(change.sort_order, item);
        } else old.set(change.mod_id, item);
      }
      const rest = old.values();
      const next = Array.from({ length: old.size + moved.size }, (_, sort_order) => ({
        ...(moved.get(sort_order) ?? rest.next().value),
        sort_order,
      }));
      items.splice(0, items.length, ...next);
      packItems.set(id, items);
      packRevisions.set(id, revision + 1);
    }
    return send({ modpack_id: id, revision: packRevisions.get(id) ?? 0, items });
  }
  if (path === '/resources') {
    if (req.method === 'POST') {
      const entity =
        body.owner_type === 'games'
          ? games.find((g) => g.id === body.owner_id)
          : body.owner_type === 'modpacks'
            ? packs.find((p) => p.id === body.owner_id)
            : mods.find((m) => m.id === body.owner_id);
      if (!entity) return send({ detail: 'Unknown entity' }, 404);
      const item = { id: nextId++, ...body };
      entity.resources.push(item);
      return send(item, 201);
    }
    return send(list(resources(), url));
  }
  if (/^\/resources\/\d+$/.test(path)) {
    const id = Number(path.split('/').pop());
    const entity = [...mods, ...games, ...packs].find((m) => m.resources.some((r) => r.id === id));
    if (!entity) return send({ detail: 'Unknown resource' }, 404);
    const item = entity.resources.find((r) => r.id === id);
    if (req.method === 'PATCH') {
      Object.assign(item, body);
      return send(item);
    }
    if (req.method === 'DELETE') {
      entity.resources = entity.resources.filter((r) => r.id !== id);
      return send({});
    }
    return send(item);
  }
  if (
    ['/tags', '/tag-groups', '/tags/merge'].includes(path) &&
    req.method === 'POST' &&
    !body.language
  )
    return send({ detail: 'Language required' }, 422);
  if (path === '/tags/merge' && req.method === 'POST') {
    const items = tagList.filter((tag) => body.tags.includes(tag.id));
    if (items.length < 2) return send({ detail: 'Need at least two tags' }, 422);
    const merged = {
      id: items[0].id,
      name: body.title,
      language: body.language,
      translations: Object.assign({}, ...items.map((tag) => tag.translations)),
      game_id: items[0].game_id,
      group: groups.find((g) => g.id === body.group_id),
    };
    updateTagNames(merged, { translations: body.translations });
    tagList = tagList.filter((t) => !body.tags.includes(t.id));
    tagList.push(merged);
    return send(merged);
  }
  if (path === '/tags') {
    if (req.method === 'POST') {
      const tag = { id: nextId++, ...body, group: groups.find((g) => g.id === body.group_id) };
      tagList.push(tag);
      return send(tag, 201);
    }
    return send(list(tagList, url));
  }
  if (path === '/tag-groups') {
    if (req.method === 'POST') {
      const group = { id: nextId++, ...body };
      groups.push(group);
      return send(group, 201);
    }
    return send(list(groups, url));
  }
  if (/^\/tag-groups\/\d+$/.test(path)) {
    const item = groups.find((g) => g.id === Number(path.split('/').pop()));
    if (!item) return send({}, 404);
    updateTagNames(item, body);
    return send(item);
  }
  if (/^\/tags\/\d+$/.test(path)) {
    const id = Number(path.split('/').pop());
    const item = tagList.find((t) => t.id === id);
    if (!item) return send({}, 404);
    if (req.method === 'PATCH') {
      updateTagNames(item, body);
      if ('group_id' in body) item.group = groups.find((g) => g.id === body.group_id);
      return send(item);
    }
    if (req.method === 'DELETE') {
      tagList = tagList.filter((t) => t.id !== id);
      return send({});
    }
  }
  if (path === '/uploads' && req.method === 'POST') {
    const id = String(nextId++);
    const upload = {
      ...body,
      id,
      status: 'waiting',
      transfer_url: 'http://127.0.0.1:6672/transfer/upload?id=' + id,
      ws_url: 'ws://127.0.0.1:6672/transfer/ws/' + id,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    };
    if (body.kind === 'resource_image') {
      const entity = [...mods, ...games, ...packs].find(
        (e) =>
          e.id === body.resource_owner_id &&
          (body.resource_owner_type === 'mods'
            ? mods.includes(e)
            : body.resource_owner_type === 'games'
              ? games.includes(e)
              : packs.includes(e)),
      );
      if (!entity) return send({}, 404);
      const rid = nextId++;
      upload.resource_id = rid;
      entity.resources.push({
        id: rid,
        owner_type: body.resource_owner_type,
        owner_id: entity.id,
        type: body.resource_type,
        sort_order: body.resource_sort_order,
        url: 'http://127.0.0.1:6672/uploaded/' + rid,
      });
    }
    if (body.kind === 'mod_archive') upload.build_id = 100000 + body.owner_id;
    uploads.set(id, upload);
    return send(upload, 201);
  }
  if (/^\/uploads\/\d+(?:\/credential)?$/.test(path)) {
    const upload = uploads.get(path.split('/')[2]);
    if (!upload) return send({}, 404);
    return send(upload);
  }
  if (path === '/transfer/prepare') return send({ retry_interval_ms: 100 });
  if (path === '/profiles/99') return send({ detail: 'Profile unavailable' }, 404);
  if (path === '/genres' && req.method === 'PATCH')
    return send({ authenticated: auth, add: right(auth), edit: right(auth), delete: right(auth) });
  if (path === '/genres' && req.method === 'POST') {
    if (!auth) return send({ detail: 'Forbidden' }, 403);
    const genre = { id: nextId++, ...body };
    updateTagNames(genre, body);
    genres.push(genre);
    return send(genre, 201);
  }
  if (/^\/genres\/\d+$/.test(path)) {
    if (!auth) return send({ detail: 'Forbidden' }, 403);
    const genre = genres.find(({ id }) => id === Number(path.split('/')[2]));
    if (!genre) return send({}, 404);
    if (req.method === 'PATCH') {
      updateTagNames(genre, body);
      return send(genre);
    }
    if (req.method === 'DELETE') {
      genres = genres.filter(({ id }) => id !== genre.id);
      res.writeHead(204).end();
      return;
    }
  }
  if (path === '/genres') {
    const term = url.searchParams.get('name')?.toLowerCase() ?? '';
    return send(
      list(
        genres.filter((genre) =>
          [genre.name, ...Object.values(genre.translations)].some((name) =>
            name.toLowerCase().includes(term),
          ),
        ),
        url,
      ),
    );
  }
  if (path === '/rights-sets')
    return send(list([{ id: 1, name: 'Default', permissions: '', is_default: true }], url));
  if (/^\/games\/\d+\/mod-moderators$/.test(path))
    return send(
      list(
        moderators.filter((item) => item.game_id === Number(path.split('/')[2])),
        url,
      ),
    );
  if (/^\/games\/\d+\/mod-moderators\/\d+$/.test(path)) {
    if (!auth) return send({}, 403);
    const [, , game, , user] = path.split('/');
    const game_id = Number(game);
    const user_id = Number(user);
    const old = moderators.find((item) => item.game_id === game_id && item.user_id === user_id);
    const rules = Object.fromEntries(
      (old?.permissions_override ?? '')
        .split(',')
        .filter(Boolean)
        .map((v) => v.split('=')),
    );
    const changes = body?.permissions_override;
    for (const key of changes?.remove ?? []) delete rules[key];
    for (const [key, value] of Object.entries({ ...changes?.add, ...changes?.update }))
      rules[key] = Number(value);
    moderators = moderators.filter((item) => item.game_id !== game_id || item.user_id !== user_id);
    if (req.method === 'PATCH')
      moderators.push({
        game_id,
        user_id,
        rights_set_id: body.rights_set_id ?? old?.rights_set_id ?? 1,
        permissions_override:
          Object.entries(rules)
            .map(([k, v]) => k + '=' + v)
            .join(',') || null,
      });
    res.writeHead(204).end();
    return;
  }
  if (path === '/profiles/17/avatar' && req.method === 'DELETE') {
    if (!auth) return send({}, 403);
    user.avatar_url = '';
    res.writeHead(204).end();
    return;
  }
  if (path === '/profiles') return send(list([user], url));
  if (/^\/profiles\/\d+$/.test(path)) {
    if (req.method === 'PATCH') Object.assign(user, body);
    return send({
      general: user,
      rating: url.searchParams.getAll('include').includes('rating')
        ? {
            profile_id: user.id,
            rating: profileVote === 1 ? 100 : 0,
            votes_count: Number(Boolean(profileVote)),
            current_vote: auth ? profileVote : undefined,
          }
        : undefined,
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
  if (/^\/profiles\/\d+\/rating$/.test(path) && req.method === 'PUT') {
    if (!auth) return send({ detail: 'Forbidden' }, 403);
    profileVote = body.value;
    return send({
      profile_id: user.id,
      rating: profileVote === 1 ? 100 : 0,
      votes_count: Number(Boolean(profileVote)),
    });
  }
  if (/^\/(mods|modpacks|profiles)\/\d+\/rating$/.test(path))
    return send({ rating: 95, votes_count: 24, mod_id: 3, modpack_id: 1, profile_id: 17 });
  if (/^\/mods\/\d+\/download-url$/.test(path))
    return send(
      {
        mod_id: 3,
        download_url: 'http://127.0.0.1:6672/archive.tar.zst',
        build_id: Number(url.searchParams.get('build_id')),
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
// The fixture only emits a ready message. The application still exercises its actual
// WebSocket admission, HTTP upload and completion polling protocol.
server.on('upgrade', (request, socket) => {
  const key = request.headers['sec-websocket-key'];
  if (!key || !request.url.startsWith('/transfer/ws/')) {
    socket.destroy();
    return;
  }
  const accept = createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
      accept +
      '\r\n\r\n',
  );
  const message = Buffer.from(JSON.stringify({ event: 'queue', status: 'ready' }));
  socket.write(Buffer.concat([Buffer.from([0x81, message.length]), message]));
  socket.on('error', () => socket.destroy());
  socket.on('data', () => {});
});
server.listen(port, '127.0.0.1', () => console.log('Mock API up'));
