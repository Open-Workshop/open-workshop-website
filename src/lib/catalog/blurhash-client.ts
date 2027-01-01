import type { PublicConfig } from '#lib/config.ts';
type Hash = {
  path: string;
  blurhash: string;
  width: number;
  height: number;
  animated?: boolean | null;
};
export async function fetchBlurhashes(config: PublicConfig, paths: string[]): Promise<Hash[]> {
  const origin = new URL(config.storage).origin;
  const unique = [
    ...new Set(
      paths.filter((path) => {
        try {
          const url = new URL(path);
          return url.origin === origin && url.pathname.startsWith('/download/');
        } catch {
          return false;
        }
      }),
    ),
  ];
  if (!unique.length) return [];
  try {
    const response = await fetch(origin + '/blurhashes', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paths: unique }),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
    if (!response.ok) return [];
    const result = (await response.json()) as { items?: Hash[] };
    return (result.items ?? []).filter(
      (item) =>
        typeof item.blurhash === 'string' &&
        Number.isFinite(item.width) &&
        Number.isFinite(item.height) &&
        item.width > 0 &&
        item.height > 0 &&
        unique.includes(item.path),
    );
  } catch {
    return [];
  }
}
export type { Hash };
