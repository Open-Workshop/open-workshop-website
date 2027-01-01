import { config } from '#lib/server/config.server.ts';
export function GET() {
  const clean = [
    'page',
    'name',
    'game',
    'kind',
    'sgame',
    'sort',
    'tags',
    'excluded_tags',
    'genres',
    'size_direct_min',
    'size_direct_max',
    'size_torrent_min',
    'size_torrent_max',
    'size_unpacked_min',
    'size_unpacked_max',
    'dependencies',
    'excluded_dependencies',
    'excluded_conflicts',
    'independents',
  ];
  return new Response(
    [
      'User-agent: *',
      ...clean.map((name) => 'Clean-param: ' + name + ' /'),
      'Allow: /',
      'Disallow: /mod/*/download',
      'Disallow: /mod/*/edit',
      'Disallow: /modpack/*/edit',
      'Disallow: /game/*/edit',
      'Disallow: /user/*/settings',
      'Disallow: /api/',
      'Disallow: /login',
      'Sitemap: ' + config().origin + '/sitemap.xml',
      '',
    ].join('\n'),
    { headers: { 'content-type': 'text/plain; charset=utf-8' } },
  );
}
