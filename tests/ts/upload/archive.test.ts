import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveAccept, archiveFormat } from '#lib/archive.ts';

test('file picker and signed archive format agree', () => {
  for (const suffix of archiveAccept.split(',')) {
    const aliases: Record<string, string> = {
      '.tgz': 'tar.gz',
      '.txz': 'tar.xz',
      '.tzst': 'tar.zst',
    };
    assert.equal(archiveFormat('mod.1' + suffix.toUpperCase()), aliases[suffix] ?? suffix.slice(1));
  }
  for (const name of ['mod.zip.exe', 'file.gz', 'mod.zst', 'mod.rar.part', 'file']) {
    assert.throws(() => archiveFormat(name), RangeError);
  }
});
