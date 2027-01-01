const extensions = {
  '.jar': 'jar',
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

export function archiveSuffix(filename: string) {
  const name = filename.toLowerCase();
  const match = Object.keys(extensions).find((suffix) => name.endsWith(suffix));
  return match ? filename.slice(-match.length) : '';
}

export function archiveFormat(filename: string) {
  const suffix = archiveSuffix(filename);
  if (!suffix) throw new RangeError('Unsupported archive format');
  return extensions[suffix.toLowerCase() as keyof typeof extensions];
}

export function validArchiveStem(stem: string) {
  return (
    !!stem &&
    stem.trim() === stem &&
    !stem.startsWith('.') &&
    !stem.endsWith('.') &&
    !/[/\\<>:"|?*\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(stem)
  );
}
