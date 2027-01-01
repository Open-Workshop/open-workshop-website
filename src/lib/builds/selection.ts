import type { CatalogCard } from '#lib/api/types.ts';

export function cardLink(card: Pick<CatalogCard, 'kind' | 'id' | 'versionId' | 'buildId'>) {
  if (card.kind === 'game') return '/?kind=mod&game=' + card.id;
  const path = '/' + card.kind + '/' + card.id;
  return card.kind === 'mod' && card.versionId && card.buildId
    ? path + '?version=' + card.versionId + '&build=' + card.buildId
    : path;
}

export function selectionUrl(current: string, file: { version_id: number; id: number }) {
  const url = new URL(current);
  url.searchParams.set('version', String(file.version_id));
  url.searchParams.set('build', String(file.id));
  return url;
}

function readId(params: URLSearchParams, name: string) {
  const values = params.getAll(name);
  if (!values.length) return undefined;
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0]) || Number(values[0]) > 2147483647)
    return null;
  return Number(values[0]);
}

export function requestedFile(params: URLSearchParams) {
  const version = readId(params, 'version');
  const build = readId(params, 'build');
  return version === null || build === null ? null : { version, build };
}
