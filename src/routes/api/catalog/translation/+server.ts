import type { RequestHandler } from './$types';
import { requestTranslation } from '#lib/server/translation.server.ts';
import { renderDescription } from '#lib/server/description.server.ts';
import { isLanguage } from '#lib/i18n/locale.ts';
import { shortText } from '#lib/description-codec.js';

const headers = {
  'content-type': 'application/x-ndjson; charset=utf-8',
  'cache-control': 'private, no-store',
  'x-accel-buffering': 'no',
};

export const POST: RequestHandler = async (event) => {
  const { request, url } = event;
  const endpoint = process.env.OW_TRANSLATOR_URL;
  if (
    !endpoint ||
    request.headers.get('origin') !== url.origin ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return new Response(null, { status: 403 });
  const get = (name: string) => url.searchParams.get(name) ?? '';
  const kind = get('kind'),
    id = get('id'),
    field = get('field'),
    target = get('target');
  const hash = request.headers.get('x-source-sha256') ?? '';
  if (
    !['mod', 'game', 'modpack'].includes(kind) ||
    !/^[1-9]\d{0,9}$/.test(id) ||
    !['short_description', 'description'].includes(field) ||
    !isLanguage(target) ||
    !/^[a-f0-9]{64}$/.test(hash)
  )
    return new Response(null, { status: 400 });
  let response: Response;
  try {
    response = await requestTranslation(event, kind, id, field, target, hash);
  } catch {
    return new Response(null, { status: 503 });
  }
  if (!response.ok || !response.body)
    return new Response(null, { status: response.ok ? 502 : response.status });
  const brief = field === 'short_description';
  let text = '',
    pending = '';
  const body = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(
      new TransformStream<string, string>({
        transform(chunk, controller) {
          const lines = (pending + chunk).split('\n');
          pending = lines.pop()!;
          for (const line of lines) {
            if (!line) continue;
            const message = JSON.parse(line);
            if (message.done) {
              // A formatting retry replaces the incomplete first stream in one step.
              if (typeof message.replacement === 'string') text = message.replacement;
              controller.enqueue(
                JSON.stringify({
                  done: true,
                  replacement: message.replacement,
                  html: renderDescription(text, brief),
                  summary: brief ? shortText(text) : '',
                }) + '\n',
              );
            } else if (typeof message.delta === 'string') {
              text += message.delta;
              controller.enqueue(line + '\n');
            } else controller.enqueue('{"error":true}\n');
          }
        },
      }),
    )
    .pipeThrough(new TextEncoderStream());
  return new Response(body, { headers });
};
