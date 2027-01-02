import type { RequestHandler } from './$types';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { config } from '#lib/server/config.server.ts';
import { previewTarget, publicPreview } from '#lib/server/link-preview.server.ts';

const maxBytes = 8 * 1024 * 1024;
async function loadCover(url: string) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'ScrapingOWDB/LinkPreview/1' },
    redirect: 'error',
    signal: AbortSignal.timeout(4500),
  });
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(?:webp|png|jpeg)\b/.test(response.headers.get('content-type') ?? '') ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    await response.body?.cancel();
    return null;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function jpeg(raw: Buffer) {
  return sharp(raw, { limitInputPixels: 24_000_000, pages: 1 })
    .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#111214' })
    .jpeg({ quality: 84 })
    .toBuffer();
}

let fallback: Buffer | undefined;
export const GET: RequestHandler = async ({ url, locals }) => {
  const target = previewTarget(url.searchParams.get('page') ?? '/');
  if (!target) return new Response(null, { status: 404 });
  const info = await publicPreview(target, config(), locals.language);
  if (!info) return new Response(null, { status: 404 });
  let image: Buffer | undefined;
  if (info.logo) {
    try {
      const raw = await loadCover(info.logo);
      if (raw) image = await jpeg(raw);
    } catch {
      // A damaged cover must not replace the card with a broken image.
    }
  }
  if (!image) {
    if (!fallback) {
      // Adapter-node serves public assets from the release's build/client.
      // Avoid going through the public host (and another browser check).
      const icon = await readFile(
        (import.meta.env.DEV ? 'static' : 'build/client') + '/assets/images/favicon.png',
      );
      fallback = await sharp(icon)
        .extend({ top: 68, bottom: 67, left: 210, right: 210, background: '#111214' })
        .flatten({ background: '#111214' })
        .jpeg({ quality: 90 })
        .toBuffer();
    }
    image = fallback;
  }
  return new Response(new Uint8Array(image), {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=120',
      'x-content-type-options': 'nosniff',
    },
  });
};
