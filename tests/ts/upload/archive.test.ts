import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveAccept, archiveFormat, archiveSuffix, validArchiveStem } from '#lib/archive.ts';

test('file picker and signed archive format agree', () => {
  for (const suffix of archiveAccept.split(',')) {
    const aliases: Record<string, string> = {
      '.tgz': 'tar.gz',
      '.txz': 'tar.xz',
      '.tzst': 'tar.zst',
    };
    assert.equal(archiveSuffix('mod.1' + suffix.toUpperCase()), suffix.toUpperCase());
    assert.equal(archiveFormat('mod.1' + suffix.toUpperCase()), aliases[suffix] ?? suffix.slice(1));
  }
  for (const name of ['mod.zip.exe', 'file.gz', 'mod.zst', 'mod.rar.part', 'file']) {
    assert.throws(() => archiveFormat(name), RangeError);
  }
});

test('editing a build name keeps the extension separate from the stem', () => {
  for (const name of ['Mod 1.0', '模组', 'Мод (Forge)']) assert.ok(validArchiveStem(name));
  for (const name of [
    '',
    '.',
    '..',
    '.hidden',
    ' a',
    'a.',
    'a ',
    'a:b',
    'a/b',
    'a\\b',
    'a\nb',
    'a\u202eb',
  ])
    assert.ok(!validArchiveStem(name));
});
