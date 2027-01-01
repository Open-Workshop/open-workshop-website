import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memberChanges } from '../../../src/lib/modpack/changes.ts';

const row = (id: number) => ({ id, build_id: 10 * id, auto_added: false });
const old = [1, 2, 3, 4, 5].map((mod_id) => ({ mod_id, ...row(mod_id) }));
test('one move, one update, no rewritten neighbours', () => {
  assert.equal(memberChanges(12, old, old), undefined);
  assert.deepEqual(memberChanges(12, old, [2, 3, 4, 5, 1].map(row)), {
    revision: 12,
    add: [],
    remove: [],
    update: [{ mod_id: 1, sort_order: 4 }],
  });
});
test('insertion, removal and pin update preserve implicit order', () => {
  const next = [row(3), row(6), { ...row(4), build_id: 41 }, row(5)];
  assert.deepEqual(memberChanges(7, old, next), {
    revision: 7,
    add: [{ mod_id: 6, build_id: 60, sort_order: 1, auto_added: false }],
    remove: [1, 2],
    update: [{ mod_id: 4, build_id: 41 }],
  });
});

import { permissionChanges } from '../../../src/lib/api/permission-changes.ts';

test('permission updates include only touched codes and preserve explicit denials', () => {
  assert.deepEqual(
    permissionChanges(
      'mod:read=1,mod:edit=1,game:create=1',
      'mod:read=1,mod:edit=0,mod:admin=0',
      'invalid',
    ),
    {
      add: { 'mod:admin': false },
      update: { 'mod:edit': false },
      remove: ['game:create'],
    },
  );
  assert.throws(() => permissionChanges('', 'mod:edit=0,mod:edit=1', 'invalid'));
});
