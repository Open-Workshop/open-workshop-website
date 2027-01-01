export type MirrorKey = { source: 'steam' | 'factorio'; id: string };

function isSteam(url: URL) {
  return ['steamcommunity.com', 'www.steamcommunity.com'].includes(url.hostname);
}

function parseUrl(href: string) {
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

export function validMirrorKey(source: string | null, id: string | null): MirrorKey | null {
  if (!id) return null;
  if (source === 'steam' && /^[1-9]\d{0,19}$/.test(id)) return { source, id };
  if (
    source === 'factorio' &&
    /^[\w. -]{1,255}$/.test(id) &&
    id === id.trim() &&
    id !== '.' &&
    id !== '..'
  )
    return { source, id };
  return null;
}

// Interpret only documented link shapes. Never follow redirects or fetch a supplied URL.
export function externalDestination(href: string, localOrigins: readonly string[]): URL | null {
  let url = parseUrl(href);
  if (!url || !['https:', 'http:'].includes(url.protocol)) return null;
  if (isSteam(url) && !url.port && /^\/linkfilter\/?$/i.test(url.pathname)) {
    const target = parseUrl(url.searchParams.get('u') ?? url.searchParams.get('url') ?? '');
    if (
      target &&
      ['https:', 'http:'].includes(target.protocol) &&
      !localOrigins.includes(target.origin)
    )
      url = target;
  }
  return localOrigins.includes(url.origin) ? null : url;
}

export function mirrorKey(url: URL): MirrorKey | null {
  if (url.port || url.username || url.password || !['https:', 'http:'].includes(url.protocol))
    return null;
  if (isSteam(url) && /^\/(?:sharedfiles|workshop)\/filedetails\/?$/i.test(url.pathname)) {
    const ids = url.searchParams.getAll('id');
    return ids.length === 1 ? validMirrorKey('steam', ids[0]) : null;
  }
  if (url.hostname === 'mods.factorio.com') {
    const path =
      /^\/mod\/([^/]+)(?:\/(?:downloads|changelog|discussion|dependencies|statistics|gallery))?\/?$/.exec(
        url.pathname,
      );
    if (!path) return null;
    try {
      return validMirrorKey('factorio', decodeURIComponent(path[1]));
    } catch {
      return null;
    }
  }
  return null;
}
