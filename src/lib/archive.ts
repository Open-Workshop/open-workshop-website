const extensions = {
  '.zip': 'zip',
  '.7z': '7z',
  '.rar': 'rar',
  '.tar': 'tar',
  '.tar.gz': 'tar.gz',
  '.tgz': 'tar.gz',
  '.tar.xz': 'tar.xz',
  '.txz': 'tar.xz',
  '.tar.zst': 'tar.zst',
  '.tzst': 'tar.zst',
} as const;

export const archiveAccept = Object.keys(extensions).join(',');
export const archiveFormats = [...new Set(Object.values(extensions))].join(', ');

export function archiveFormat(filename: string) {
  const name = filename.toLowerCase();
  const match = Object.entries(extensions).find(([suffix]) => name.endsWith(suffix));
  if (!match) throw new RangeError('Unsupported archive format');
  return match[1];
}
