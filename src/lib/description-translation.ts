import type { CatalogKind } from '#lib/api/types.ts';
import type { Language } from '#lib/i18n/locale.ts';

export type Description = {
  kind: CatalogKind;
  id: number;
  field: 'description' | 'short_description';
  target: Language;
  source: string;
};
type Update = { text: string; html?: string; summary?: string };
type Listener = (result: Update | null) => void;
type Job = { abort: AbortController; listeners: Set<Listener>; current: Update };
const pending = new Map<string, Job>();

async function stream(input: Description, job: Job) {
  const { kind, id, field, target, source } = input;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  const params = new URLSearchParams({ kind, id: String(id), field, target });
  const response = await fetch('/api/catalog/translation?' + params, {
    method: 'POST',
    headers: { 'x-source-sha256': hash },
    signal: job.abort.signal,
  });
  if (!response.ok || !response.body) throw new Error('Translation unavailable');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let timer: number | undefined;
  let pending = '',
    text = '';
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) throw new Error('Incomplete translation');
      const lines = (pending + part.value).split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.error) throw new Error('Translation failed');
        if (msg.done && typeof msg.html === 'string') {
          job.current = { text: msg.replacement ?? text, html: msg.html, summary: msg.summary };
          for (const fn of job.listeners) fn(job.current);
          return;
        }
        if (typeof msg.delta === 'string') text += msg.delta;
      }
      if (text && timer === undefined) {
        timer = window.setTimeout(() => {
          timer = undefined;
          job.current = { text };
          for (const fn of job.listeners) fn(job.current);
        }, 100);
      }
    }
  } finally {
    clearTimeout(timer);
    await reader.cancel().catch(() => {});
  }
}

function listen(input: Description, fn: Listener) {
  const key = JSON.stringify(input);
  let job = pending.get(key);
  if (!job) {
    const current: Job = {
      abort: new AbortController(),
      listeners: new Set(),
      current: { text: '' },
    };
    pending.set(key, current);
    job = current;
    void stream(input, current)
      .catch(() => {
        for (const listener of current.listeners) listener(null);
      })
      .finally(() => {
        if (pending.get(key) === current) pending.delete(key);
      });
  }
  job.listeners.add(fn);
  fn(job.current);
  return () => {
    job.listeners.delete(fn);
    if (!job.listeners.size && pending.get(key) === job) {
      pending.delete(key);
      job.abort.abort();
    }
  };
}

// Observe the description itself, not the tile. The same guard works for scrollable previews.
export function translateWhenVisible(node: HTMLElement, input: Description, fn: Listener) {
  if (!input.source.trim() || !window.IntersectionObserver) return;
  let timer: number | undefined, stop: (() => void) | undefined;
  let visible = false;
  function schedule() {
    clearTimeout(timer);
    if (visible && !document.hidden && !stop)
      timer = window.setTimeout(() => {
        if (!document.hidden && visible && node.isConnected) stop = listen(input, fn);
      }, 350);
  }
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      visible =
        entry.isIntersecting &&
        entry.intersectionRect.height > 0 &&
        entry.intersectionRect.width > 0;
      schedule();
    },
    { threshold: 0.00001 },
  );
  observer.observe(node);
  document.addEventListener('visibilitychange', schedule);
  return () => {
    observer.disconnect();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
    stop?.();
  };
}
