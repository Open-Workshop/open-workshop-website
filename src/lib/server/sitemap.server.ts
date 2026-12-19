import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise';
import { mkdir, readFile, writeFile, rename, stat, unlink, readdir, open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { trace, SpanStatusCode, metrics } from '@opentelemetry/api';
import { config, required, positive } from './config.server';

export const SHARD_SIZE = 49000;
export const MAX_SHARD = Math.floor((2147483647 - 1) / SHARD_SIZE);
const HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';
const XML_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const HEADERS = { 'content-type': 'application/xml; charset=utf-8', 'x-accel-buffering': 'no' };
const tracer = trace.getTracer('ow.sitemap');
const meter = metrics.getMeter('open-workshop-website');
const generated = meter.createCounter('ow.sitemap.responses');
let pool: Pool | undefined;
let table: string;
let ready: Promise<void> | undefined;

export function enabled() {
  const setting = required('OW_SITEMAP_ENABLED');
  if (setting !== 'true' && setting !== 'false') throw new Error('Invalid OW_SITEMAP_ENABLED');
  return setting === 'true';
}
function directory() {
  return required('OW_SITEMAP_CACHE_DIR');
}
async function database() {
  if (!pool) {
    const name = required('OW_SITEMAP_TABLE');
    if (!/^\w+$/.test(name)) throw new Error('Invalid OW_SITEMAP_TABLE');
    table = '`' + name + '`';
    const url = new URL(required('OW_SITEMAP_DATABASE_URL'));
    if (url.protocol !== 'mysql:') throw new Error('Invalid OW_SITEMAP_DATABASE_URL');
    const publicKeyPath = process.env.OW_SITEMAP_DB_PUBLIC_KEY?.trim();
    const caPath = process.env.OW_SITEMAP_DB_CA?.trim();
    pool = createPool({
      host: url.hostname,
      port: url.port ? Number(url.port) : undefined,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      timezone: 'Z',
      dateStrings: true,
      connectionLimit: positive('OW_SITEMAP_DB_POOL_SIZE'),
      enableKeepAlive: true,
      serverPublicKey: publicKeyPath ? await readFile(publicKeyPath) : undefined,
      ssl: caPath ? { ca: await readFile(caPath), rejectUnauthorized: true } : undefined,
    });
  }
  ready ??= pool
    .execute(
      'CREATE TABLE IF NOT EXISTS ' +
        table +
        ' (id INT NOT NULL PRIMARY KEY, date_update_file DATETIME NOT NULL)',
    )
    .then(() => {})
    .catch((cause) => {
      ready = undefined;
      throw cause;
    });
  await ready;
  return pool;
}
export async function closeSitemap() {
  if (pool) {
    await pool.end();
    pool = undefined;
    ready = undefined;
  }
}
const shardOf = (id: number) => Math.floor((id - 1) / SHARD_SIZE);
function xml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
function entry(location: string, lastmod?: string) {
  return (
    '<url><loc>' +
    xml(location) +
    '</loc>' +
    (lastmod ? '<lastmod>' + xml(lastmod) + '</lastmod>' : '') +
    '</url>\n'
  );
}
async function revision(shard: number) {
  try {
    return (await readFile(join(directory(), '.mods-' + shard + '.revision'), 'utf8')).trim();
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return '0'.repeat(32);
    throw cause;
  }
}
async function invalidate(shard: number) {
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const path = join(dir, '.mods-' + shard + '.revision');
  const tmp = path + '.' + randomUUID() + '.tmp';
  await writeFile(tmp, randomUUID().replace(/-/g, ''), 'utf8');
  await rename(tmp, path);
  for (const name of await readdir(dir))
    if (name.startsWith('mods-' + shard + '-') && name.endsWith('.xml'))
      await unlink(join(dir, name)).catch((cause) => {
        if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause;
      });
}
export async function recordEvent(payload: unknown) {
  if (!payload || typeof payload !== 'object') return false;
  const data = payload as Record<string, unknown>;
  if (!['mod.added', 'mod.changed', 'mod.deleted'].includes(String(data.event))) return false;
  const id = Number(data.id),
    visibility = Number(data.public);
  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    id > 2147483647 ||
    data.public == null ||
    !Number.isInteger(visibility)
  )
    return false;
  const condition = data.condition == null ? 0 : Number(data.condition);
  if (!Number.isInteger(condition)) return false;
  const parsed = new Date(String(data.occurred_at ?? ''));
  const timestamp = (Number.isNaN(parsed.getTime()) ? new Date() : parsed)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
  const db = await database();
  if (data.event === 'mod.deleted' || visibility !== 0 || condition !== 0)
    await db.execute('DELETE FROM ' + table + ' WHERE id=?', [id]);
  else
    await db.execute(
      'INSERT INTO ' +
        table +
        ' (id,date_update_file) VALUES (?,?) ON DUPLICATE KEY UPDATE date_update_file=VALUES(date_update_file)',
      [id, timestamp],
    );
  // Invalidate even when retrying a committed event whose earlier cache update failed.
  await invalidate(shardOf(id));
  return true;
}
export async function sitemapIndex() {
  const origin = xml(config().origin);
  const shards = new Set([0]);
  if (enabled()) {
    const db = await database();
    const [rows] = await db.query<(RowDataPacket & { shard: number })[]>(
      'SELECT DISTINCT FLOOR((id-1)/?) AS shard FROM ' + table + ' WHERE id>0 ORDER BY shard',
      [SHARD_SIZE],
    );
    for (const row of rows) shards.add(Number(row.shard));
  }
  return new Response(
    HEADER +
      '<sitemapindex xmlns="' +
      XML_NS +
      '">\n' +
      [...shards]
        .map(
          (shard) =>
            '<sitemap><loc>' + origin + '/sitemaps/mods-' + shard + '.xml</loc></sitemap>\n',
        )
        .join('') +
      '</sitemapindex>\n',
    { headers: HEADERS },
  );
}
export async function sitemapPart(shard: number) {
  if (!Number.isSafeInteger(shard) || shard < 0 || shard > MAX_SHARD)
    return new Response('Not found', { status: 404 });
  const origin = config().origin;
  const dir = directory();
  const rev = await revision(shard);
  if (!/^[a-f0-9]{32}$/.test(rev)) throw new Error('Invalid sitemap revision');
  const target = join(dir, 'mods-' + shard + '-' + rev + '.xml');
  try {
    if (!enabled()) throw Object.assign(new Error(), { code: 'ENOENT' });
    const info = await stat(target);
    if (
      info.size > 0 &&
      Date.now() - info.mtimeMs <= positive('OW_SITEMAP_CACHE_TTL_SECONDS') * 1000
    ) {
      const handle = await open(target, 'r');
      generated.add(1, { source: 'cache' });
      return new Response(Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>, {
        headers: HEADERS,
      });
    }
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause;
  }
  const span = tracer.startSpan('Sitemap: generate and stream', {
    attributes: { 'ow.sitemap.shard': shard },
  });
  const iterator = generate();
  let bytes = 0,
    ended = false;
  function finish(outcome: string) {
    if (ended) return;
    ended = true;
    span.setAttribute('ow.sitemap.outcome', outcome);
    span.setAttribute('ow.sitemap.bytes_produced', bytes);
    if (outcome === 'error') span.setStatus({ code: SpanStatusCode.ERROR });
    span.end();
    generated.add(1, { source: 'generated', outcome });
  }
  async function* generate() {
    await mkdir(dir, { recursive: true });
    const temporary = target + '.' + randomUUID() + '.tmp';
    const file = await open(temporary, 'wx');
    try {
      let chunk = HEADER + '<urlset xmlns="' + XML_NS + '">\n';
      if (shard === 0)
        chunk += entry(origin + '/about', '2023-10-11') + entry(origin + '/', '2023-10-11');
      await file.writeFile(chunk);
      yield Buffer.from(chunk);
      if (enabled()) {
        const db = await database();
        const end = (shard + 1) * SHARD_SIZE + 1;
        let after = shard * SHARD_SIZE;
        // Keyset paging limits memory and allows the first bytes to leave before MySQL responds.
        while (true) {
          const [rows] = await db.execute<
            (RowDataPacket & { id: number; date_update_file: string })[]
          >(
            'SELECT id,date_update_file FROM ' +
              table +
              ' WHERE id>? AND id<? ORDER BY id LIMIT 1000',
            [after, end],
          );
          if (!rows.length) break;
          chunk = rows
            .map((row) => entry(origin + '/mod/' + row.id, row.date_update_file.slice(0, 10)))
            .join('');
          await file.writeFile(chunk);
          yield Buffer.from(chunk);
          after = rows[rows.length - 1].id;
        }
      }
      chunk = '</urlset>\n';
      await file.writeFile(chunk);
      yield Buffer.from(chunk);
      await file.close();
      if (enabled() && rev === (await revision(shard))) {
        await rename(temporary, target);
        if (rev !== (await revision(shard))) await unlink(target).catch(() => {});
      }
    } finally {
      await file.close().catch(() => {});
      await unlink(temporary).catch(() => {});
    }
  }
  return new Response(
    new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await iterator.next();
          if (next.done) {
            finish('complete');
            controller.close();
          } else {
            bytes += next.value.byteLength;
            controller.enqueue(next.value);
          }
        } catch (cause) {
          finish('error');
          controller.error(cause);
        }
      },
      async cancel() {
        try {
          await iterator.return(undefined);
        } finally {
          finish('disconnected');
        }
      },
    }),
    { headers: HEADERS },
  );
}
